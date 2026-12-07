package main

import (
	"encoding/json"
 "io"
 "net/http"
 "time"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func sample() Snapshot {
	var s Snapshot
	s.Provider.AppID = 730
	s.Provider.SteamID = "76561198000000001"
	s.Player.SteamID = s.Provider.SteamID
	s.Player.Activity = "playing"
	s.Player.Team = "CT"
	s.Map.Phase = "live"
	s.Map.Name = "de_mirage"
	return s
}
func TestOnlyOwnLiveCS2(t *testing.T) {
	s := sample()
	if !s.valid() {
		t.Fatal("valid player rejected")
	}
	for _, change := range []func(*Snapshot){func(s *Snapshot) { s.Provider.AppID = 570 }, func(s *Snapshot) { s.Player.SteamID = "spectator" }, func(s *Snapshot) { s.Player.Activity = "menu" }, func(s *Snapshot) { s.Map.Phase = "warmup" }, func(s *Snapshot) { s.Player.Team = "" }, func(s *Snapshot) { s.Player.State.Kills = -1 }} {
		s = sample()
		change(&s)
		if s.valid() {
			t.Fatal("invalid state accepted")
		}
	}
	s = sample()
	w := s.wire(3)
	if w["seq"] != 3 || w["live"] != true {
		t.Fatal(w)
	}
	if _, ok := w["auth"]; ok {
		t.Fatal("local secret leaked")
	}
}
func TestInstallIsLimitedToGSIConfig(t *testing.T) {
	root := t.TempDir()
	t.Setenv("APPDATA", root)
	t.Setenv("XDG_CONFIG_HOME", root)
	dir := filepath.Join(root, "game", "csgo", "cfg")
	os.MkdirAll(dir, 0700)
	existing := filepath.Join(dir, "autoexec.cfg")
	os.WriteFile(existing, []byte("keep"), 0600)
	if e := install(root, "TOKEN"); e != nil {
		t.Fatal(e)
	}
	b, _ := os.ReadFile(filepath.Join(dir, "gamestate_integration_dropso.cfg"))
	if !strings.Contains(string(b), "127.0.0.1:28743/gsi") || !strings.Contains(string(b), "TOKEN") {
		t.Fatal(string(b))
	}
	b, _ = os.ReadFile(existing)
	if string(b) != "keep" {
		t.Fatal("other config changed")
	}
	if install("relative", "x") == nil || install(t.TempDir(), "x") == nil {
		t.Fatal("invalid folder accepted")
	}
}
func TestDisconnectedAndOldSessionJobsAreIgnored(t *testing.T) {
	c := client{active: false, session: "new", seq: 3}
	c.process(queuedSnapshot{sample(), "new"})
	if c.seq != 3 {
		t.Fatal("disconnected delivery")
	}
	c.active = true
	c.process(queuedSnapshot{sample(), "old"})
	if c.seq != 3 {
		t.Fatal("old queued data crossed sessions")
	}
}

func TestRoundKillsNeverMatchTotals(t *testing.T) {
	s := sample()
	if err := json.Unmarshal([]byte(`{"player":{"state":{"round_kills":2},"match_stats":{"kills":37}}}`), &s); err != nil {
		t.Fatal(err)
	}
	if s.wire(1)["kills"] != 2 {
		t.Fatal("sent match totals instead of round kills")
	}
	if !strings.Contains(cfg("x"), `"player_state" "1"`) {
		t.Fatal("round state not requested")
	}
}

func TestSpectatorCannotSupplyKillsButOwnerCanWinAfterDeath(t *testing.T) {
	owner := sample()
	owner.Map.Mode = "competitive"
	owner.Map.Round = 5
	owner.Round.Phase = "live"
	owner.Player.State.Kills = 2
	observed := owner
	observed.Player.SteamID = "76561198000000002"
	observed.Player.State.Kills = 9
	if ownRound(observed, &owner).valid() {
		t.Fatal("spectator kills accepted")
	}
	observed.Round.Phase = "over"
	observed.Round.WinTeam = "CT"
	result := ownRound(observed, &owner)
	if !result.valid() || result.Player.State.Kills != 2 || result.Player.Team != owner.Player.Team {
		t.Fatal("lost own identity or used spectator kills")
	}
	observed.Map.Round++
	if result := ownRound(observed, &owner); !result.valid() || result.Player.State.Kills != 2 {
		t.Fatal("lost owner's result when round counter increments")
	}
	observed.Map.Round++
	if ownRound(observed, &owner).valid() {
		t.Fatal("cached owner crossed more than one round")
	}
}

func TestQueueDropsUnchangedFramesAndNeverBlocks(t *testing.T) {
 x:=client{active:true,session:"test",queue:make(chan queuedSnapshot,2)}
 s:=sample();s.Provider.Timestamp=time.Now().Unix()
 if !x.enqueue(s)||!x.enqueue(s)||len(x.queue)!=1{t.Fatal("unchanged packets queued")}
 s.Player.State.Kills=1;x.enqueue(s)
 s.Player.State.Kills=2;if !x.enqueue(s)||len(x.queue)!=2{t.Fatal("queue blocked")}
 if (<-x.queue).Snapshot.Player.State.Kills!=1||(<-x.queue).Snapshot.Player.State.Kills!=2{t.Fatal("latest changes were not retained")}
 x.active=false;if !x.enqueue(s)||len(x.queue)!=0||x.lastGSI==""{t.Fatal("disconnected diagnostics failed")}
}
func TestLocalSecretPersistsWithoutSavingAccountKey(t *testing.T){
 root:=t.TempDir();t.Setenv("APPDATA",root);t.Setenv("XDG_CONFIG_HOME",root)
 a,b:=localSecret(),localSecret();if len(a)!=48||a!=b{t.Fatal("local GSI token not stable")}
}
type fakeTransport func(*http.Request)(*http.Response,error)
func (f fakeTransport) RoundTrip(r *http.Request)(*http.Response,error){return f(r)}
func TestTemporaryServerFailureKeepsSessionAndRetriesSameSequence(t *testing.T){
 old:=httpClient;t.Cleanup(func(){httpClient=old})
 codes:=[]int{503,503,200,409};seqs:=[]float64{};calls:=0
 httpClient=&http.Client{Transport:fakeTransport(func(r *http.Request)(*http.Response,error){
 if r.URL.Path!="/api/connect/snapshot"{return &http.Response{StatusCode:200,Body:io.NopCloser(strings.NewReader("{}"))},nil}
 var data map[string]any;_ = json.NewDecoder(r.Body).Decode(&data);seqs=append(seqs,data["seq"].(float64))
 code:=codes[calls];calls++;body:="{}";if code==503{body="{\"error\":\"connect_unavailable\"}"};if code==409{body="{\"error\":\"session_closed\"}"}
 return &http.Response{StatusCode:code,Body:io.NopCloser(strings.NewReader(body))},nil
 })}
 x:=client{active:true,session:"test",token:"token"};s:=sample();s.Provider.Timestamp=time.Now().Unix()
 x.process(queuedSnapshot{s,"test"});if !x.active||x.session!="test"||calls!=2||seqs[0]!=seqs[1]{t.Fatal("transient failure closed session or duplicated sequence")}
 x.process(queuedSnapshot{s,"test"});if !x.active||x.last==""||seqs[2]!=2{t.Fatal("did not recover")}
 x.process(queuedSnapshot{s,"test"});if x.active||x.session!=""{t.Fatal("server stop ignored")}
}

func TestTerminalRoundTransitions(t *testing.T) {
 owner:=sample()
 owner.Map.Mode="competitive"
 owner.Map.Round=11
 owner.Round.Phase="live"
 owner.Provider.Timestamp=100
 owner.Player.State.Kills=3
 for _,phase:=range []string{"intermission","gameover"} {
  t.Run(phase,func(t *testing.T){
   end:=owner
   end.Map.Phase=phase
   end.Map.Round++
   end.Provider.Timestamp++
   end.Round.Phase="over"
   end.Round.WinTeam="CT"
   end.Player.State.Kills=4
   end.Player.Activity="menu"
   normalized:=ownRound(end,&owner)
   if !normalized.valid() || normalized.Round.Phase!="over" || normalized.Round.WinTeam!="CT" || normalized.Player.State.Kills!=4 || normalized.Map.Round!=12 {t.Fatal("terminal result lost",normalized)}
   // Team swap or spectator must not substitute another player's kills.
   end.Player.Team="T"
   end.Player.State.Kills=0
   end.Player.SteamID="76561198000000002"
   normalized=ownRound(end,&owner)
   if !normalized.valid() || normalized.Player.Team!="CT" || normalized.Player.State.Kills!=3 {t.Fatal("terminal spectator/side change not normalized",normalized)}
   // No trustworthy prior live round: no terminal reward frame.
   if ownRound(end,nil).valid(){t.Fatal("unobserved terminal accepted")}
   stale:=owner;stale.Provider.Timestamp=-1000
   if ownRound(end,&stale).valid(){t.Fatal("stale live round reused")}
   ended:=owner;ended.Round.Phase="over"
   if ownRound(end,&ended).valid(){t.Fatal("completed round reused")}
   wrong:=end;wrong.Map.Round+=2
   if ownRound(wrong,&owner).valid(){t.Fatal("unrelated round accepted")}
   wrong=end;wrong.Map.Name="de_nuke"
   if ownRound(wrong,&owner).valid(){t.Fatal("cross-map result accepted")}
   wrong=end;wrong.Map.Phase="warmup"
   if ownRound(wrong,&owner).valid(){t.Fatal("warmup accepted")}
   // Explicit winner is still required by the server.
   end.Round.WinTeam=""
   pending:=ownRound(end,&owner)
   if !pending.valid() || pending.Round.WinTeam!="" || pending.Round.Phase!="over" {t.Fatal("pending frame fabricated winner or lost result")}
   end.Round.WinTeam="T"
   end.Round.Phase=""
   final:=ownRound(end,&owner)
   if !final.valid() || final.Round.Phase!="over" || final.Round.WinTeam!="T" {t.Fatal("explicit terminal winner lost")}
  })
 }
}

func TestTerminalPendingWinnerKeepsLiveBaseline(t *testing.T){
 old:=httpClient;t.Cleanup(func(){httpClient=old})
 var packets []map[string]any
 httpClient=&http.Client{Transport:fakeTransport(func(r *http.Request)(*http.Response,error){
  var data map[string]any;_ = json.NewDecoder(r.Body).Decode(&data);packets=append(packets,data)
  return &http.Response{StatusCode:200,Body:io.NopCloser(strings.NewReader("{}"))},nil
 })}
 x:=client{active:true,session:"test",token:"token"}
 owner:=sample();owner.Round.Phase="live";owner.Map.Mode="competitive";owner.Map.Round=11;owner.Provider.Timestamp=time.Now().Unix();owner.Player.State.Kills=3
 x.process(queuedSnapshot{owner,"test"})
 end:=owner;end.Map.Phase="intermission";end.Map.Round=12;end.Round.Phase="over";end.Player.State.Kills=4
 x.process(queuedSnapshot{end,"test"})
 if x.own==nil||x.own.Round.Phase!="live"{t.Fatal("pending frame erased live baseline")}
 end.Round.WinTeam="CT";end.Player.SteamID="76561198000000002";end.Player.State.Kills=9
 x.process(queuedSnapshot{end,"test"})
 if len(packets)!=3||packets[1]["winner"]!=""||packets[2]["winner"]!="CT"||packets[2]["kills"]!=float64(4)||packets[2]["live"]!=true{t.Fatal("terminal transition did not reach server",packets)}
}

func TestAdvancedFreezetimeResultFromStreamTrace(t *testing.T) {
 owner:=sample()
 owner.Map.Mode="competitive"
 owner.Map.Round=21
 owner.Round.Phase="live"
 owner.Provider.Timestamp=1796670286
 owner.Player.State.Kills=2
 end:=owner
 end.Map.Round=22
 end.Map.Phase="gameover"
 end.Round.Phase="freezetime"
 end.Round.WinTeam="T"
 end.Provider.Timestamp++
 end.Player.Activity="menu"
 got:=ownRound(end,&owner)
 if !got.valid() || got.Round.Phase!="over" || got.Round.WinTeam!="T" || got.Player.State.Kills!=2 || got.Map.Round!=22 || got.Player.Team!="CT" { t.Fatal("lost real two-kill end frame",got) }
 // A normal round transition can retain the result after the end phase.
 end.Map.Phase="live"
 end.Player.Activity="playing"
 if got:=ownRound(end,&owner);!got.valid()||got.Round.Phase!="over"{t.Fatal("explicit advanced live-map result discarded",got)}
 // A fresh freeze frame without a winner does not create an award.
 end.Round.WinTeam=""
 if got:=ownRound(end,&owner);got.Round.Phase!="freezetime"{t.Fatal("inferred a missing winner",got)}
 end.Round.WinTeam="T"
 end.Map.Round=21
 if got:=ownRound(end,&owner);got.Round.Phase!="freezetime"{t.Fatal("same-count freeze incorrectly closed round",got)}
 end.Map.Round=23
 if got:=ownRound(end,&owner);got.Round.Phase!="freezetime"{t.Fatal("crossed more than one round",got)}
 end.Map.Round=22
 prior:=owner;prior.Round.Phase="over"
 if got:=ownRound(end,&prior);got.Round.Phase!="freezetime"{t.Fatal("duplicate completion accepted",got)}
 end.Map.Phase="warmup"
 if got:=ownRound(end,&owner);got.Round.Phase!="freezetime"{t.Fatal("warmup accepted",got)}
}

func TestTraceRedactsIdentityAndLocalSecret(t *testing.T){
 path:=filepath.Join(t.TempDir(),"telemetry.jsonl")
 owner:=sample()
 owner.Player.State.Kills=2
 owner.Auth.Token="PRIVATE_LOCAL_SECRET"
 spectator:=owner
 spectator.Player.SteamID="76561198000000002"
 spectator.Player.State.Kills=99
 appendTrace(path,map[string]any{"raw":traceFrame(spectator),"sent":traceFrame(owner),"seq":3,"status":"accepted"})
 data,e:=os.ReadFile(path);if e!=nil{t.Fatal(e)}
 for _,secret:=range []string{owner.Provider.SteamID,spectator.Player.SteamID,owner.Auth.Token}{if strings.Contains(string(data),secret){t.Fatal("trace exposed private identifier")}}
 var frame map[string]any
 if e=json.Unmarshal(data,&frame);e!=nil{t.Fatal(e)}
 raw:=frame["raw"].(map[string]any);sent:=frame["sent"].(map[string]any)
 if raw["kills"]!=nil||raw["own"]!=false||sent["kills"]!=float64(2)||sent["own"]!=true{t.Fatal("trace confused spectator with owner",frame)}
}
