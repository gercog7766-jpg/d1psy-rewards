//go:build windows

package main

import (
	"context"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"runtime"
	"strings"
	"syscall"
	"time"
	"unsafe"
)

func hiddenRegistry(args ...string) ([]byte, error) {
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	cmd := exec.CommandContext(ctx,"reg.exe",args...)
	cmd.SysProcAttr=&syscall.SysProcAttr{HideWindow:true,CreationFlags:0x08000000}
	return cmd.Output()
}
func openBrowser(url string) { exec.Command("rundll32", "url.dll,FileProtocolHandler", url).Start() }
func steamRoots() []string {
	roots := []string{filepath.Join(os.Getenv("ProgramFiles(x86)"), "Steam"), filepath.Join(os.Getenv("ProgramFiles"), "Steam")}
	b, _ := hiddenRegistry("query", `HKCU\Software\Valve\Steam`, "/v", "SteamPath")
	m := regexp.MustCompile(`REG_SZ\s+([^\r\n]+)`).FindStringSubmatch(string(b))
	if len(m) > 1 {
		roots = append(roots, m[1])
	}
	return roots
}
func autostartEnabled() bool {
	key := `HKCU\Software\Microsoft\Windows\CurrentVersion\Run`
	_, err := hiddenRegistry("query", key, "/v", "DropsoConnect"); return err == nil
}
func autostart(enabled bool) error {
	key := `HKCU\Software\Microsoft\Windows\CurrentVersion\Run`
	if !enabled {
		_, err := hiddenRegistry("delete", key, "/v", "DropsoConnect", "/f"); return err
	}
	p, e := os.Executable()
	if e != nil {
		return e
	}
	_, err := hiddenRegistry("add", key, "/v", "DropsoConnect", "/t", "REG_SZ", "/d", `"`+p+`" --startup`, "/f"); return err
}

var user32 = syscall.NewLazyDLL("user32.dll")
var shell32 = syscall.NewLazyDLL("shell32.dll")
var uxtheme = syscall.NewLazyDLL("uxtheme.dll")
var gdi32 = syscall.NewLazyDLL("gdi32.dll")

type point struct{ X, Y int32 }
type msg struct {
	Hwnd           uintptr
	Message        uint32
	Wparam, Lparam uintptr
	Time           uint32
	Pt             point
	Private        uint32
}
type wc struct {
	Size, Style                   uint32
	Proc                          uintptr
	ClsExtra, WndExtra            int32
	Instance, Icon, Cursor, Brush uintptr
	Menu, Name                    *uint16
	SmallIcon                     uintptr
}
type notify struct {
	Size                uint32
	Wnd                 uintptr
	ID, Flags, Callback uint32
	Icon                uintptr
	Tip                 [128]uint16
	State, StateMask    uint32
	Info                [256]uint16
	Timeout             uint32
	Title               [64]uint16
	InfoFlags           uint32
	Guid                [16]byte
	Balloon             uintptr
}

var mainWindow uintptr
var moduleInstance uintptr
var controls = map[int]uintptr{}
var rowIDs = [6]string{"kill1", "kill2", "kill3", "kill4", "ace", "win"}
var rowLabels = [6]string{"1+ убийство за раунд", "2+ убийства за раунд", "3+ убийства за раунд", "4+ убийства за раунд", "Эйс · 5 убийств", "Победа в раунде"}
const (
 idPath = 100
 idInstall = 101
 idToken = 102
 idLoad = 103
 idSave = 104
 idConnect = 105
 idDisconnect = 106
 idAuto = 107
 idCopyObs = 108
 idStatus = 109
 idLast = 110
 idLookback = 111
 idEventBase = 200
 idTypeBase = 210
 idCoinMinBase = 220
 idCoinMaxBase = 230
 idSkinMinBase = 240
 idSkinMaxBase = 250
)
var kernel32=syscall.NewLazyDLL("kernel32.dll")
var appCallback uintptr
var windowClass *uint16
var trayHwnd uintptr
var fontRegular, fontBold, brushBackground, brushSurface, brushInput, brushAccent, brushSecondary uintptr
var taskBusy bool
var startupPending = true
var trayReady bool
var lastRenderedStatus,lastRenderedGSI,lastRenderedSent string
var taskResults = make(chan taskResult, 1)
var scrollX, scrollY int
const virtualWidth, virtualHeight = 760, 420

type taskResult struct { id int; success string; err error }

const wmTaskDone = 0x8002
const wmRefreshStatus = 0x8003
const wmStartupReady = 0x8004
type startupResult struct { path string; auto bool; err error }
var startupResults = make(chan startupResult,1)

func wide(s string) *uint16 { p, _ := syscall.UTF16PtrFromString(s); return p }
func color(r, g, b byte) uintptr { return uintptr(uint32(r) | uint32(g)<<8 | uint32(b)<<16) }
func makeBrush(rgb uintptr) uintptr { h, _, _ := gdi32.NewProc("CreateSolidBrush").Call(rgb); return h }
func createFont(weight, height int32) uintptr {
	h, _, _ := gdi32.NewProc("CreateFontW").Call(uintptr(height), 0, 0, 0, uintptr(weight), 0, 0, 0, 1, 0, 0, 5, 0, uintptr(unsafe.Pointer(wide("Segoe UI"))))
	return h
}
func control(parent uintptr, id int, class, text string, style uint32, x, y, w, h int) uintptr {
	hw, _, _ := user32.NewProc("CreateWindowExW").Call(0, uintptr(unsafe.Pointer(wide(class))), uintptr(unsafe.Pointer(wide(text))), uintptr(style|0x50000000), uintptr(x), uintptr(y), uintptr(w), uintptr(h), parent, uintptr(id), moduleInstance, 0)
	controls[id] = hw
	if font := fontRegular; font != 0 { user32.NewProc("SendMessageW").Call(hw, 0x0030, font, 1) }
	if class == "BUTTON" || class == "COMBOBOX" || class == "EDIT" { uxtheme.NewProc("SetWindowTheme").Call(hw, uintptr(unsafe.Pointer(wide(""))), uintptr(unsafe.Pointer(wide("")))) }
	return hw
}
func textControl(parent uintptr, id int, text string, x, y, w, h int, bold bool) {
	hwndControl := control(parent, id, "STATIC", text, 0, x, y, w, h)
	font := fontRegular
	if bold { font = fontBold }
	if font != 0 { user32.NewProc("SendMessageW").Call(hwndControl, 0x0030, font, 1) }
}
func setText(id int, s string) { if h := controls[id]; h != 0 { user32.NewProc("SetWindowTextW").Call(h, uintptr(unsafe.Pointer(wide(s)))) } }
func getText(id int) string {
	h := controls[id]; if h == 0 { return "" }
	n, _, _ := user32.NewProc("GetWindowTextLengthW").Call(h)
	buf := make([]uint16, n+1)
	user32.NewProc("GetWindowTextW").Call(h, uintptr(unsafe.Pointer(&buf[0])), uintptr(len(buf)))
	return syscall.UTF16ToString(buf)
}
func checked(id int) bool { v, _, _ := user32.NewProc("SendMessageW").Call(controls[id], 0x00f0, 0, 0); return v == 1 }
func setChecked(id int, v bool) { n := uintptr(0); if v { n = 1 }; user32.NewProc("SendMessageW").Call(controls[id], 0x00f1, n, 0) }
func comboSet(id int, v string) {
	h := controls[id]; label := "Монеты"; if v == "skin" { label = "Скин из каталога" }
	idx, _, _ := user32.NewProc("SendMessageW").Call(h, 0x014d, ^uintptr(0), uintptr(unsafe.Pointer(wide(label))))
	user32.NewProc("SendMessageW").Call(h, 0x014e, idx, 0)
}
func comboGet(id int) string {
	h := controls[id]; idx, _, _ := user32.NewProc("SendMessageW").Call(h, 0x0147, 0, 0)
	if int32(idx) < 0 { return "coins" }
	buf := make([]uint16, 64); user32.NewProc("SendMessageW").Call(h, 0x0148, idx, uintptr(unsafe.Pointer(&buf[0])))
	if syscall.UTF16ToString(buf) == "Скин из каталога" { return "skin" }
	return "coins"
}
func showWindow(){if mainWindow!=0{user32.NewProc("ShowWindow").Call(mainWindow,9);user32.NewProc("SetForegroundWindow").Call(mainWindow)}}
func showExistingWindow() bool { h,_,_:=user32.NewProc("FindWindowW").Call(uintptr(unsafe.Pointer(wide("DropsoConnectMainWindow"))),0);if h==0{return false};user32.NewProc("ShowWindowAsync").Call(h,9);user32.NewProc("SetForegroundWindow").Call(h);return true }
func showStartupError(s string){user32.NewProc("MessageBoxW").Call(0,uintptr(unsafe.Pointer(wide(s))),uintptr(unsafe.Pointer(wide("Dropso Connect"))),0x10)}
func nativeStatus(s string){if s!=lastRenderedStatus{lastRenderedStatus=s;setText(idStatus,s)}}
func setCue(id int, text string) { if h := controls[id]; h != 0 { user32.NewProc("SendMessageW").Call(h, 0x1501, 1, uintptr(unsafe.Pointer(wide(text)))) } }
func button(parent uintptr, id int, label string, primary bool, x, y, w, h int) uintptr {
	style := uint32(0x00008000)
	if primary { style |= 0x00000001 }
	return control(parent, id, "BUTTON", label, style, x, y, w, h)
}
func createMainControls(hwnd uintptr) {
 textControl(hwnd,1,"DROPSO CONNECT 3.1",20,16,700,34,true)
 textControl(hwnd,2,"CS2 · фоновый клиент. Награды и правила на сайте.",20,53,700,26,false)
 textControl(hwnd,3,"Папка Counter-Strike 2",20,92,700,24,true)
 control(hwnd,idPath,"EDIT","",0x00800000|0x00000080,20,120,490,34)
 button(hwnd,idInstall,"Настроить CS2",true,526,120,210,34)
 user32.NewProc("EnableWindow").Call(controls[idInstall],0)
 setCue(idPath,"Поиск Steam…")
 textControl(hwnd,4,"Авторизация аккаунта DROPSO",20,169,700,24,true)
 textControl(hwnd,5,"Подтверди устройство в браузере один раз.",20,198,480,34,false)
 button(hwnd,idConnect,"Войти через DROPSO",true,526,198,210,34)
 
 button(hwnd,idLoad,"Настройки в браузере",false,20,249,230,38)
 button(hwnd,idDisconnect,"Выйти",false,262,249,146,38)
 button(hwnd,idCopyObs,"Свернуть в трей",false,420,249,316,38)
 control(hwnd,idAuto,"BUTTON","Запускать вместе с Windows (в трее)",0x00000003|0x00010000,20,302,700,30)
 user32.NewProc("EnableWindow").Call(controls[idAuto],0)
 control(hwnd,idStatus,"STATIC","Настройте игру и войдите через DROPSO.",0,20,345,716,42)
 control(hwnd,idLast,"STATIC","CS2: нет данных · Dropso: нет отправок",0,20,391,716,25)
}
func runTask(id int, success string, fn func() error) {
 if taskBusy{return};taskBusy=true
 for _, b:=range []int{idInstall,idConnect,idDisconnect,idAuto}{user32.NewProc("EnableWindow").Call(controls[b],0)}
 nativeStatus("Выполняется запрос…")
 go func(){err:=fn();taskResults<-taskResult{id:id,success:success,err:err};user32.NewProc("PostMessageW").Call(mainWindow,wmTaskDone,0,0)}()
}
func hideToTray(){if trayReady{user32.NewProc("ShowWindow").Call(mainWindow,0)}else{user32.NewProc("ShowWindow").Call(mainWindow,6)}}
func handleCommand(id int){
 switch id {
 case idLoad: openBrowser(site+"/connect/settings")
 case idCopyObs: hideToTray()
 case idInstall: path:=getText(idPath);runTask(id,"CS2 настроена. После первого запуска перезапусти игру.",func()error{return installGame(path)})
 case idConnect: runTask(id,"Подключено. Ожидаем CS2.",authorizeDevice)
 case idDisconnect: runTask(id,"Выход из аккаунта выполнен.",forgetDevice)
 case idAuto: enabled:=checked(idAuto);runTask(id,"Автозапуск обновлён.",func()error{return autostart(enabled)})
 }
}
func refreshStatus(){
 c.mu.Lock();status,last,gsi:=c.status,c.last,c.lastGSI;c.mu.Unlock()
 if (!taskBusy||strings.HasPrefix(status,"Код устройства:"))&&status!=""{nativeStatus(status)}
 if gsi!=lastRenderedGSI||last!=lastRenderedSent{lastRenderedGSI,lastRenderedSent=gsi,last;if gsi==""{gsi="нет данных"};if last==""{last="нет отправок"};setText(idLast,"CS2: "+gsi+" · Dropso: "+last)}
}
func setControlColors(hdc, hwnd uintptr, which uint32) uintptr {
	if which == 0x0133 { // edit controls
		gdi32.NewProc("SetTextColor").Call(hdc, color(246, 241, 252))
		gdi32.NewProc("SetBkColor").Call(hdc, color(35, 26, 49))
		return brushInput
	}
	if which == 0x0135 { // buttons and checkboxes
		gdi32.NewProc("SetTextColor").Call(hdc, color(246, 241, 252))
		controlID, _, _ := user32.NewProc("GetDlgCtrlID").Call(hwnd)
		if int(controlID) == idConnect || int(controlID) == idInstall { gdi32.NewProc("SetBkColor").Call(hdc, color(132, 55, 216)); return brushAccent }
		gdi32.NewProc("SetBkColor").Call(hdc, color(35, 26, 49)); return brushSecondary
	}
	if which == 0x0134 { // dropdown list
		gdi32.NewProc("SetTextColor").Call(hdc, color(246, 241, 252))
		gdi32.NewProc("SetBkColor").Call(hdc, color(35, 26, 49))
		return brushInput
	}
	gdi32.NewProc("SetTextColor").Call(hdc, color(235, 226, 246))
	gdi32.NewProc("SetBkMode").Call(hdc, 1)
	return brushBackground
}
func finishTask() {
	var result taskResult
	select { case result = <-taskResults: default: return }
	taskBusy = false
	for _, buttonID := range []int{idInstall,idConnect,idDisconnect,idAuto} { if startupPending && (buttonID==idInstall || buttonID==idAuto) {continue};user32.NewProc("EnableWindow").Call(controls[buttonID], 1) }
	if result.err != nil { setAppStatus(result.err.Error()); return }
	if result.id==idConnect {setText(idToken,"")}
	setAppStatus(result.success)
}
func setAppStatus(s string) { c.mu.Lock(); c.status = s; c.mu.Unlock(); nativeStatus(s) }
func updateScrollRanges(hwnd uintptr) {
	var rect struct{ Left, Top, Right, Bottom int32 }
	user32.NewProc("GetClientRect").Call(hwnd, uintptr(unsafe.Pointer(&rect)))
	maxX, maxY := virtualWidth-int(rect.Right), virtualHeight-int(rect.Bottom)
	if maxX < 0 { maxX = 0 }; if maxY < 0 { maxY = 0 }
	if scrollX > maxX { scrollX = maxX }; if scrollY > maxY { scrollY = maxY }
	user32.NewProc("SetScrollRange").Call(hwnd, 0, 0, uintptr(maxX), 1)
	user32.NewProc("SetScrollRange").Call(hwnd, 1, 0, uintptr(maxY), 1)
	user32.NewProc("SetScrollPos").Call(hwnd, 0, uintptr(scrollX), 1)
	user32.NewProc("SetScrollPos").Call(hwnd, 1, uintptr(scrollY), 1)
}
func scrollWindow(hwnd uintptr, horizontal, vertical int) {
	newX, newY := scrollX+horizontal, scrollY+vertical
	var rect struct{ Left, Top, Right, Bottom int32 }
	user32.NewProc("GetClientRect").Call(hwnd, uintptr(unsafe.Pointer(&rect)))
	maxX, maxY := virtualWidth-int(rect.Right), virtualHeight-int(rect.Bottom)
	if maxX < 0 { maxX = 0 }; if maxY < 0 { maxY = 0 }
	if newX < 0 { newX = 0 }; if newY < 0 { newY = 0 }
	if newX > maxX { newX = maxX }; if newY > maxY { newY = maxY }
	dx, dy := newX-scrollX, newY-scrollY
	if dx == 0 && dy == 0 { return }
	scrollX, scrollY = newX, newY
	user32.NewProc("ScrollWindowEx").Call(hwnd, uintptr(-dx), uintptr(-dy), 0, 0, 0, 0, 0, 0x0007)
	user32.NewProc("SetScrollPos").Call(hwnd, 0, uintptr(scrollX), 1)
	user32.NewProc("SetScrollPos").Call(hwnd, 1, uintptr(scrollY), 1)
}
func windowProcedure(hwnd uintptr, m uint32, wp, lp uintptr) uintptr {
	switch m {
	case 0x0001:
		mainWindow = hwnd
		createMainControls(hwnd)
		user32.NewProc("SetTimer").Call(hwnd, 1, 1000, 0)
		return 0
	case 0x0111:
		id := int(wp & 0xffff)
		if lp != 0 && (wp>>16)&0xffff == 0 && id >= idInstall && id <= idCopyObs { handleCommand(id) }
		return 0
	case 0x0005:
		updateScrollRanges(hwnd); return 0
	case 0x0114, 0x0115:
		request := int(wp & 0xffff)
		thumb := int((wp >> 16) & 0xffff)
		if m == 0x0115 {
			switch request { case 0: scrollWindow(hwnd, 0, -40); case 1: scrollWindow(hwnd, 0, 40); case 2: scrollWindow(hwnd, 0, -300); case 3: scrollWindow(hwnd, 0, 300); case 4, 5: scrollWindow(hwnd, 0, thumb-scrollY); case 6: scrollWindow(hwnd, 0, -scrollY); case 7: scrollWindow(hwnd, 0, virtualHeight-scrollY) }
		} else {
			switch request { case 0: scrollWindow(hwnd, -50, 0); case 1: scrollWindow(hwnd, 50, 0); case 2: scrollWindow(hwnd, -300, 0); case 3: scrollWindow(hwnd, 300, 0); case 4, 5: scrollWindow(hwnd, thumb-scrollX, 0); case 6: scrollWindow(hwnd, -scrollX, 0); case 7: scrollWindow(hwnd, virtualWidth-scrollX, 0) }
		}
		return 0
	case 0x020a:
		delta := int(int16(uint16((wp >> 16) & 0xffff)))
		if delta > 0 { scrollWindow(hwnd, 0, -120) } else if delta < 0 { scrollWindow(hwnd, 0, 120) }
		return 0
	case 0x0133, 0x0134, 0x0135, 0x0138:
		return setControlColors(wp, lp, m)
	case wmTaskDone:
		finishTask(); return 0
	case wmStartupReady:
		select {case result:=<-startupResults:
			startupPending=false
			if getText(idPath)=="" {setText(idPath,result.path)}
			setCue(idPath,"Укажи путь к папке CS2")
			setChecked(idAuto,result.auto);if !taskBusy {user32.NewProc("EnableWindow").Call(controls[idAuto],1);user32.NewProc("EnableWindow").Call(controls[idInstall],1)}
			if result.err!=nil && !taskBusy {setAppStatus("CS2: "+result.err.Error())}
 if !taskBusy&&hasDeviceToken(){runTask(idConnect,"Подключено. Ожидаем CS2.",restoreDevice)}
		default:};return 0
	case wmRefreshStatus, 0x0113:
		refreshStatus(); return 0
	case 0x0010:
        hideToTray(); return 0
    case 0x0112:
        if wp&0xfff0==0xf020 {hideToTray();return 0}
	case 0x8005:
        user32.NewProc("DestroyWindow").Call(hwnd);return 0
	case 0x0002:
		user32.NewProc("KillTimer").Call(hwnd, 1)
		user32.NewProc("PostQuitMessage").Call(0); return 0
	}
	r, _, _ := user32.NewProc("DefWindowProcW").Call(hwnd, uintptr(m), wp, lp)
	return r
}
func runTray(open, exit func()) {
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()
	moduleInstance,_,_=kernel32.NewProc("GetModuleHandleW").Call(0)
	fontRegular = createFont(400, -18)
	fontBold = createFont(700, -19)
	brushBackground = makeBrush(color(14, 10, 22))
	brushSurface = makeBrush(color(25, 18, 36))
	brushInput = makeBrush(color(35, 26, 49))
	brushAccent = makeBrush(color(132, 55, 216))
	brushSecondary = makeBrush(color(48, 36, 63))
	windowClass = wide("DropsoConnectMainWindow")
	appCallback = syscall.NewCallback(windowProcedure)
	var cl wc
	cl.Size = uint32(unsafe.Sizeof(cl))
	cl.Proc = appCallback
	cl.Name = windowClass
	cl.Brush = brushBackground
	cl.Instance=moduleInstance
	cl.Cursor,_,_=user32.NewProc("LoadCursorW").Call(0,32512)
	if atom,_,_:=user32.NewProc("RegisterClassExW").Call(uintptr(unsafe.Pointer(&cl)));atom==0 {showStartupError("Не удалось зарегистрировать окно Dropso Connect.");return}
	width, height := 800, 490
	screenW, _, _ := user32.NewProc("GetSystemMetrics").Call(0)
	screenH, _, _ := user32.NewProc("GetSystemMetrics").Call(1)
	if int(screenW) < width+60 { width = int(screenW)-60 }
	if int(screenH) < height+100 { height = int(screenH)-100 }
	if width < 520 { width = 520 }; if height < 360 { height = 360 }
	hwnd, _, _ := user32.NewProc("CreateWindowExW").Call(0, uintptr(unsafe.Pointer(windowClass)), uintptr(unsafe.Pointer(wide("Dropso Connect "+version))), 0x00ff0000, 30, 30, uintptr(width), uintptr(height), 0, 0, moduleInstance, 0)
	if hwnd==0 {showStartupError("Не удалось создать окно Dropso Connect.");return}
	mainWindow = hwnd
	if len(os.Args)<=1 || os.Args[1]!="--startup" {showWindow();user32.NewProc("UpdateWindow").Call(hwnd)}
	go func(){p:=detect();var err error;if p!=""{err=installGame(p)};startupResults<-startupResult{path:p,auto:autostartEnabled(),err:err};user32.NewProc("PostMessageW").Call(hwnd,wmStartupReady,0,0)}()

	name := wide("DropsoConnectTray")
	proc := syscall.NewCallback(func(w uintptr, m uint32, wp, lp uintptr) uintptr {
		if m == 0x8001 {
			if lp == 0x202 || lp == 0x203 { open() }
			if lp == 0x205 {
				menu, _, _ := user32.NewProc("CreatePopupMenu").Call()
				for _, x := range []struct { id uintptr; label string }{{1, "Открыть Dropso Connect"}, {4, "Настройки в браузере"}, {2, "Выйти из аккаунта"}, {3, "Выход"}} {
					t := wide(x.label); user32.NewProc("AppendMenuW").Call(menu, 0, x.id, uintptr(unsafe.Pointer(t)))
				}
				var p point
				user32.NewProc("GetCursorPos").Call(uintptr(unsafe.Pointer(&p)))
				user32.NewProc("SetForegroundWindow").Call(w)
				id, _, _ := user32.NewProc("TrackPopupMenu").Call(menu, 0x100, uintptr(p.X), uintptr(p.Y), 0, w, 0)
				user32.NewProc("DestroyMenu").Call(menu)
				switch id { case 1: open(); case 2: runTask(idDisconnect,"Выход из аккаунта выполнен.",forgetDevice); case 3: if !taskBusy{taskBusy=true;nativeStatus("Завершаем подключение…");go func(){exit();user32.NewProc("PostMessageW").Call(mainWindow,0x8005,0,0)}()}; case 4: openBrowser(site+"/connect/settings") }
			}
			return 0
		}
		r, _, _ := user32.NewProc("DefWindowProcW").Call(w, uintptr(m), wp, lp)
		return r
	})
	var trayClass wc
	trayClass.Size = uint32(unsafe.Sizeof(trayClass))
	trayClass.Proc = proc
	trayClass.Name = name
	trayClass.Instance=moduleInstance
	user32.NewProc("RegisterClassExW").Call(uintptr(unsafe.Pointer(&trayClass)))
	trayHwnd, _, _ = user32.NewProc("CreateWindowExW").Call(0, uintptr(unsafe.Pointer(name)), uintptr(unsafe.Pointer(name)), 0, 0, 0, 0, 0, 0, 0, moduleInstance, 0)
	icon, _, _ := user32.NewProc("LoadIconW").Call(0, 32516)
	n := notify{Wnd: trayHwnd, ID: 1, Flags: 7, Callback: 0x8001, Icon: icon}
	n.Size = uint32(unsafe.Sizeof(n))
	copy(n.Tip[:], syscall.StringToUTF16("Dropso Connect "+version+" · CS2"))
	added,_,_:=shell32.NewProc("Shell_NotifyIconW").Call(0, uintptr(unsafe.Pointer(&n)))
 trayReady=added!=0
 if !trayReady{showWindow();nativeStatus("Не удалось создать значок трея. Окно будет сворачиваться в панель задач.")}
	defer shell32.NewProc("Shell_NotifyIconW").Call(2, uintptr(unsafe.Pointer(&n)))
	if trayReady && len(os.Args) > 1 && os.Args[1] == "--startup" { user32.NewProc("ShowWindow").Call(mainWindow, 0) }
	var m msg
	for {
		r, _, _ := user32.NewProc("GetMessageW").Call(uintptr(unsafe.Pointer(&m)), 0, 0, 0)
		if int32(r) <= 0 { break }
		user32.NewProc("TranslateMessage").Call(uintptr(unsafe.Pointer(&m)))
		user32.NewProc("DispatchMessageW").Call(uintptr(unsafe.Pointer(&m)))
	}
}
