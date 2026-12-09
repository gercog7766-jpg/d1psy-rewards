package main

import (
	"bytes"
	"crypto/rand"
	"crypto/subtle"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"sync"
	"time"
)

const site = "https://dropso.site"
const version = "3.1.0"
const protocolVersion = "1.0.1"

type Snapshot struct {
	Provider struct {
		AppID     int    `json:"appid"`
		SteamID   string `json:"steamid"`
		Timestamp int64  `json:"timestamp"`
	} `json:"provider"`
	Map struct {
		Name  string `json:"name"`
		Mode  string `json:"mode"`
		Phase string `json:"phase"`
		Round int    `json:"round"`
	} `json:"map"`
	Round struct {
		Phase   string `json:"phase"`
		WinTeam string `json:"win_team"`
	} `json:"round"`
	Player struct {
		SteamID  string `json:"steamid"`
		Team     string `json:"team"`
		Activity string `json:"activity"`
		State    struct {
			Kills int `json:"round_kills"`
		} `json:"state"`
	} `json:"player"`
	Auth struct {
		Token string `json:"token"`
	} `json:"auth"`
}

func (s Snapshot) valid() bool {
	return s.Provider.AppID == 730 && s.Provider.SteamID != "" && s.Provider.SteamID == s.Player.SteamID && s.Player.Activity == "playing" && s.Map.Phase == "live" && (s.Player.Team == "CT" || s.Player.Team == "T") && s.Map.Name != "" && s.Player.State.Kills >= 0
}
func (s Snapshot) wire(seq int) map[string]any {
	return map[string]any{"seq": seq, "at": s.Provider.Timestamp, "steamId": s.Provider.SteamID, "map": s.Map.Name, "mode": s.Map.Mode, "round": s.Map.Round, "phase": s.Round.Phase, "team": s.Player.Team, "winner": s.Round.WinTeam, "kills": s.Player.State.Kills, "live": s.valid()}
}

type queuedSnapshot struct {
	Snapshot Snapshot
	Session  string
}
type client struct {
	mu                           sync.Mutex
	token, session, status, last string
	seq                          int
	active                       bool
	own                          *Snapshot
	queue                        chan queuedSnapshot
	local                        string
	lastGSI                      string
	lastQueued *Snapshot
	lastQueuedAt time.Time
	tracePath string
}

var c = client{status: "Отключено. Подключитесь перед стримом.", queue: make(chan queuedSnapshot, 24)}
var startupError string
var httpClient = &http.Client{Timeout: 4*time.Second, CheckRedirect: func(req *http.Request, via []*http.Request) error {return http.ErrUseLastResponse}}
type remoteError struct{ code, message string; retry bool }
func (e *remoteError) Error() string {return e.message}

func remoteMethod(method,path,token string,body any) (map[string]any, error) {
	var raw io.Reader
	if body!=nil { b,_:=json.Marshal(body);raw=bytes.NewReader(b) }
	req, e := http.NewRequest(method, site+path, raw)
	if e != nil {
		return nil, e
	}
	if body!=nil { req.Header.Set("Content-Type", "application/json") }
	req.Header.Set("Authorization", "Bearer "+token)
	r, e := httpClient.Do(req)
	if e != nil {
		return nil, &remoteError{"network","Нет связи с Dropso. Проверяем подключение…",true}
	}
	defer r.Body.Close()
	var data map[string]any
	decodeErr := json.NewDecoder(io.LimitReader(r.Body, 1<<20)).Decode(&data)
	if r.StatusCode != 200 {
		switch data["error"] {
		case "session_closed": return nil, &remoteError{"session_closed","Сессия остановлена в браузере. Подключитесь снова.",false}
		case "stale_snapshot": return nil, &remoteError{"stale_snapshot","Пакет CS2 устарел. Ожидаем свежие данные.",false}
		case "invalid_key":
			return nil, &remoteError{"invalid_key","Авторизация истекла или отозвана. Войдите через DROPSO снова.",false}
		case "owner_required":
			return nil, &remoteError{"owner_required","Аккаунт больше не имеет доступа к Connect.",false}
		case "invalid_config":
			return nil, fmt.Errorf("Проверь настройки: значение «от» не должно быть больше значения «до».")
		case "connect_unavailable":
			return nil, &remoteError{"connect_unavailable","Dropso временно не отвечает. Проверяем связь…",true}
		}
		return nil, &remoteError{"http",fmt.Sprintf("Ошибка Dropso (%d).",r.StatusCode),r.StatusCode>=500||r.StatusCode==429}
	}
	if decodeErr != nil || data == nil {return nil, &remoteError{"response","Некорректный ответ Dropso.",true}}
	return data, nil
}
func remote(path, token string, body any) (map[string]any, error) { return remoteMethod("POST",path,token,body) }
func connectWithKey(token string)error{token=strings.TrimSpace(token);if len(token)!=43{return fmt.Errorf("Войдите через DROPSO")};c.disconnect();d,e:=remote("/api/connect/start",token,map[string]any{"version":protocolVersion});if e!=nil{return e};session,ok:=d["session"].(string);if !ok||session==""{return fmt.Errorf("Сервер не вернул сессию")};c.mu.Lock();c.token=token;c.session=session;c.last="";c.seq=0;c.active=true;c.status="Подключено. Ожидаем CS2 (запустите игру после настройки).";c.mu.Unlock();return nil}
func disconnectClient(){c.disconnect()}
func installGame(path string)error{return install(path,c.local)}
func (c *client) detach() (string,string) {
	c.mu.Lock()
	token, session := c.token, c.session
	c.active = false
	c.own = nil
	c.lastQueued=nil
	c.token = ""
	c.session = ""
	c.status = "Отключено"
	c.mu.Unlock()
	return token,session
}
func (c *client) disconnect(){token,session:=c.detach();if session!=""{go remote("/api/connect/stop",token,map[string]any{"session":session})}}
func (c *client) disconnectAndWait(){token,session:=c.detach();if session!=""{_,_=remote("/api/connect/stop",token,map[string]any{"session":session})}}

// Preserve the final round when GSI changes map.phase to intermission or
// gameover in the same packet as the round result. Only normalize an observed
// transition from the local player's live round; never infer a winner from a
// scoreboard, a new map, or a spectated player's kills.
func roundWinner(s Snapshot) bool {
 return s.Round.WinTeam == "CT" || s.Round.WinTeam == "T"
}
func ownRound(s Snapshot, previous *Snapshot) Snapshot {
 if previous == nil || !previous.valid() ||
  (previous.Round.Phase != "live" && previous.Round.Phase != "freezetime") ||
  s.Provider.AppID != 730 || s.Provider.SteamID != previous.Provider.SteamID ||
  s.Map.Name != previous.Map.Name || s.Map.Mode != previous.Map.Mode ||
  s.Map.Round < previous.Map.Round || s.Map.Round > previous.Map.Round+1 ||
  s.Provider.Timestamp < previous.Provider.Timestamp || s.Provider.Timestamp-previous.Provider.Timestamp > 180 {
  return s
 }
 terminal := s.Map.Phase == "intermission" || s.Map.Phase == "gameover"
 if s.Map.Phase != "live" && !terminal { return s }
 // Some CS2 result packets already report the next freezetime and the
 // incremented completed-round counter, but still carry win_team. Accept
 // only a direct transition from the observed live round with an explicit
 // winner. Never treat a freezetime heartbeat as a new completed round.
 advancedResult := previous.Round.Phase == "live" &&
  s.Map.Round == previous.Map.Round+1 &&
  s.Round.Phase == "freezetime" && roundWinner(s)
 // A terminal frame can omit round.phase but still carry the explicit
 // result. A missing winner stays pending; the server will not award it.
 if s.Round.Phase != "over" && !advancedResult && !(terminal && s.Round.Phase == "" && (roundWinner(s) || s.Map.Round == previous.Map.Round+1)) {
  return s
 }
 if s.Provider.SteamID != s.Player.SteamID || s.Player.Team != previous.Player.Team ||
  ((terminal || advancedResult) && s.Player.State.Kills < previous.Player.State.Kills) {
  s.Player = previous.Player
 }
 // This is a final frame of the previously verified live round, not a
 // new live round. Retain the protocol's existing live/over representation.
 if terminal || advancedResult {
  s.Map.Phase = "live"
  s.Player.Activity = "playing"
  s.Round.Phase = "over"
 }
 return s
}
// The last local trace is intentionally independent of the remote service.
// Record sanitized frame transitions and submission results, not credentials.
func traceFrame(s Snapshot) map[string]any {
 own := s.Provider.SteamID != "" && s.Provider.SteamID == s.Player.SteamID
 var kills any
 if own { kills=s.Player.State.Kills }
 return map[string]any{"at":s.Provider.Timestamp,"map":s.Map.Name,"mode":s.Map.Mode,"mapPhase":s.Map.Phase,"round":s.Map.Round,"phase":s.Round.Phase,"winner":s.Round.WinTeam,"team":s.Player.Team,"own":own,"activity":s.Player.Activity,"kills":kills,"live":s.valid()}
}
func appendTrace(path string, record map[string]any) {
 if path=="" {return}
 b,err:=json.Marshal(record);if err!=nil{return}
 if info,err:=os.Stat(path);err==nil && info.Size()>2*1024*1024 {
  _=os.Remove(path+".previous")
  if os.Rename(path,path+".previous")!=nil{return}
 }
 f,err:=os.OpenFile(path,os.O_CREATE|os.O_APPEND|os.O_WRONLY,0600);if err!=nil{return}
 defer f.Close()
 _,_=f.Write(append(b,'\n'))
}
func (c *client) process(job queuedSnapshot) {
 s := job.Snapshot
 c.mu.Lock()
 s = ownRound(s, c.own)
 tracePath:=c.tracePath
 traceStatus:="ignored"
 traceSeq:=0
 if tracePath!="" && c.active && job.Session==c.session {
  raw:=traceFrame(job.Snapshot);normalized:=traceFrame(s)
  defer func(){appendTrace(tracePath,map[string]any{"raw":raw,"sent":normalized,"seq":traceSeq,"status":traceStatus})}()
 }
	if c.active && job.Session == c.session && s.valid() && time.Now().Unix()-s.Provider.Timestamp<=25 && s.Provider.Timestamp-time.Now().Unix()<=25 {
		if s.Round.Phase != "over" || roundWinner(s) {
			copy := s
			c.own = &copy
		} else if c.own != nil && c.own.valid() &&
			(c.own.Round.Phase == "live" || c.own.Round.Phase == "freezetime") &&
			s.Provider.SteamID == c.own.Provider.SteamID && s.Map.Name == c.own.Map.Name &&
			s.Map.Mode == c.own.Map.Mode && s.Player.Team == c.own.Player.Team &&
			s.Map.Round >= c.own.Map.Round && s.Map.Round <= c.own.Map.Round+1 &&
			s.Provider.Timestamp >= c.own.Provider.Timestamp && s.Provider.Timestamp-c.own.Provider.Timestamp <= 180 &&
			s.Player.State.Kills >= c.own.Player.State.Kills {
			// A pending result can include the last kill before win_team.
			// Preserve that count without marking the round complete.
			copy := *c.own
			copy.Player.State.Kills = s.Player.State.Kills
			c.own = &copy
		}
	}
	if !c.active || job.Session != c.session || s.Provider.SteamID == "" || s.Provider.SteamID != s.Player.SteamID {
		c.mu.Unlock()
		return
	}
	if time.Now().Unix()-s.Provider.Timestamp > 25 || s.Provider.Timestamp-time.Now().Unix() > 25 {
		traceStatus="stale_local"
		c.status = "Данные CS2 устарели: проверяем свежие пакеты и часы Windows"
		c.mu.Unlock()
		return
	}
	c.seq++
	token, session, seq := c.token, c.session, c.seq
	traceSeq=seq
	c.mu.Unlock()
	body := s.wire(seq)
	body["session"] = session
	for attempts := 0; attempts < 2; attempts++ {
		c.mu.Lock()
		active := c.active && c.session == session
		c.mu.Unlock()
		if !active {
			return
		}
		result, err := remote("/api/connect/snapshot", token, body)
		c.mu.Lock()
		if c.session != session {
			c.mu.Unlock()
			return
		}
		if err == nil {
			traceStatus="accepted"
			if reason,ok:=result["ignored"].(string);ok { traceStatus="server_"+reason }
			c.status = "Подключено · CS2 передаёт статистику"
			c.last = time.Now().Format("15:04:05")
			c.mu.Unlock()
			return
		}
		traceStatus="remote_error"
		c.status = err.Error()
		c.mu.Unlock()
		if re,ok:=err.(*remoteError);ok {
            traceStatus=re.code
            if re.code=="stale_snapshot" {return}
            if re.retry {if attempts==0 && time.Now().Unix()-s.Provider.Timestamp<15 {time.Sleep(350*time.Millisecond);continue};return}
        }
        break
	}
	c.mu.Lock()
	if c.session == session {
		c.active = false
		c.session = ""
		c.token = ""
		c.status = "Подключение остановлено сервером. Проверьте ключ и подключитесь снова."
	}
	c.mu.Unlock()
	_,_=remote("/api/connect/stop", token, map[string]any{"session": session})
}
func secret() string { b := make([]byte, 24); rand.Read(b); return hex.EncodeToString(b) }
func cfg(token string) string {
	return fmt.Sprintf(`"Dropso Connect" { "uri" "http://127.0.0.1:28743/gsi" "timeout" "5.0" "buffer" "0.2" "throttle" "0.5" "heartbeat" "10.0" "auth" { "token" "%s" } "data" { "provider" "1" "map" "1" "round" "1" "player_id" "1" "player_state" "1" } }`, token)
}
func install(path, token string) error {
	path = strings.Trim(strings.TrimSpace(path), `"`)
	if !filepath.IsAbs(path) {
		return fmt.Errorf("Укажите полный путь к папке Counter-Strike Global Offensive")
	}
	target := filepath.Join(path, "game", "csgo", "cfg")
	if st, e := os.Stat(target); e != nil || !st.IsDir() {
		return fmt.Errorf("Не найдена папка game\\csgo\\cfg. Выберите папку Counter-Strike Global Offensive")
	}
	if err := os.WriteFile(filepath.Join(target, "gamestate_integration_dropso.cfg"), []byte(cfg(token)), 0600); err != nil {
		return err
	}
	os.MkdirAll(filepath.Dir(savedPath()), 0700)
	return os.WriteFile(savedPath(), []byte(path), 0600)
}

var libraryPath = regexp.MustCompile(`"path"\s+"([^"]+)"`)

func savedPath() string {
	dir, _ := os.UserConfigDir()
	return filepath.Join(dir, "DropsoConnect", "cs2-path.txt")
}
func detect() string {
	if b, e := os.ReadFile(savedPath()); e == nil {
		p := string(b)
		if st, e := os.Stat(filepath.Join(p, "game", "csgo", "cfg")); e == nil && st.IsDir() {
			return p
		}
	}
	roots := steamRoots()
	for _, root := range append([]string{}, roots...) {
		b, _ := os.ReadFile(filepath.Join(root, "steamapps", "libraryfolders.vdf"))
		for _, m := range libraryPath.FindAllStringSubmatch(string(b), -1) {
			roots = append(roots, strings.ReplaceAll(m[1], `\\`, `\`))
		}
	}
	for _, r := range roots {
		p := filepath.Join(r, "steamapps", "common", "Counter-Strike Global Offensive")
		if st, e := os.Stat(filepath.Join(p, "game", "csgo", "cfg")); e == nil && st.IsDir() {
			return p
		}
	}
	return ""
}
func localSecret() string {
 p:=filepath.Join(filepath.Dir(savedPath()),"gsi-token.txt")
 if b,e:=os.ReadFile(p);e==nil && regexp.MustCompile("^[a-f0-9]{48}$").Match(b){return string(b)}
 token:=secret()
 if os.MkdirAll(filepath.Dir(p),0700)==nil { _=os.WriteFile(p,[]byte(token),0600) }
 return token
}
// Keep order for meaningful transitions; drop stale/backlogged data rather than
// spending seconds processing a burst. The server remains the source of truth.
func (c *client) enqueue(s Snapshot) bool {
 c.mu.Lock()
 defer c.mu.Unlock()
 now:=time.Now();c.lastGSI=now.Format("15:04:05")
 if !c.active {return true}
 // Suppress unchanged telemetry except periodic heartbeats. Keep kills,
 // player identity, phase and round changes in their original order.
 comparable:=s;comparable.Provider.Timestamp=0;comparable.Auth.Token=""
 if c.lastQueued!=nil && *c.lastQueued==comparable && now.Sub(c.lastQueuedAt)<8*time.Second{return true}
 job:=queuedSnapshot{s,c.session}
 select{
 case c.queue<-job:
 default:
  // Never block the game's GSI request; keep the most recent state.
  select{case <-c.queue:default:}
  select{case c.queue<-job:default:return false}
  c.status="Связь перегружена: пропущены старые данные CS2"
 }
 c.lastQueued=&comparable;c.lastQueuedAt=now
 return true
}
func main() {
	c.local = localSecret()
	c.tracePath=filepath.Join(filepath.Dir(savedPath()),"telemetry.jsonl")
	listener, e := net.Listen("tcp", "127.0.0.1:28743")
	if e != nil {
		if showExistingWindow() { return }
		startupError = "Локальный порт CS2 уже занят. Закройте другую копию Dropso Connect и перезапустите программу."
		showStartupError(startupError)
		return
	}
	go func() {
		for s := range c.queue {
			c.process(s)
		}
	}()
	mux := http.NewServeMux()
	mux.HandleFunc("/gsi", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != "POST" || r.Header.Get("Origin") != "" {
			http.Error(w, "forbidden", 403)
			return
		}
		var s Snapshot
		if json.NewDecoder(io.LimitReader(r.Body, 65536)).Decode(&s) != nil || subtle.ConstantTimeCompare([]byte(s.Auth.Token), []byte(c.local)) != 1 {
			http.Error(w, "invalid", 403)
			return
		}
		if c.enqueue(s){w.WriteHeader(204)}else{http.Error(w,"busy",503)}
	})
	mux.HandleFunc("/", func(w http.ResponseWriter,r *http.Request){w.Header().Set("Cache-Control","no-store");w.Header().Set("X-Frame-Options","DENY");if r.URL.Path!="/"{http.NotFound(w,r);return};http.Error(w,"Настройки наград доступны на https://dropso.site/connect/settings.",http.StatusForbidden)})
	server := &http.Server{Handler: mux, ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 10 * time.Second, WriteTimeout: 40 * time.Second, MaxHeaderBytes: 8192}
	go server.Serve(listener)
	defer server.Close()
	runTray(func() { showWindow() }, func() { c.disconnectAndWait() })
}
