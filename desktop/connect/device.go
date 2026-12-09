package main

import (
 "fmt"
 "os"
 "path/filepath"
 "regexp"
 "strings"
 "time"
)

var validDeviceToken=regexp.MustCompile("^[A-Za-z0-9_-]{43}$")
func devicePath()string{return filepath.Join(filepath.Dir(savedPath()),"device.dpapi")}
func hasDeviceToken()bool{_,err:=os.Stat(devicePath());return err==nil}
func saveDeviceToken(token string)error{
 if !validDeviceToken.MatchString(token){return fmt.Errorf("Некорректная авторизация")}
 b,err:=protectDevice([]byte(token));if err!=nil{return err}
 dir:=filepath.Dir(devicePath());if err=os.MkdirAll(dir,0700);err!=nil{return err}
 f,err:=os.CreateTemp(dir,"device-*.tmp");if err!=nil{return err};name:=f.Name();defer os.Remove(name)
 if _,err=f.Write(b);err!=nil{f.Close();return err};if err=f.Close();err!=nil{return err};return os.Rename(name,devicePath())
}
func loadDeviceToken()(string,error){
 info,err:=os.Stat(devicePath());if err!=nil{return "",err};if info.Size()>65536{return "",fmt.Errorf("Некорректные данные устройства")}
 b,err:=os.ReadFile(devicePath());if err!=nil{return "",err};raw,err:=unprotectDevice(b);if err!=nil{return "",err}
 defer func(){for i:=range raw{raw[i]=0}}()
 token:=string(raw);if !validDeviceToken.MatchString(token){return "",fmt.Errorf("Некорректные данные устройства")};return token,nil
}
func deviceMessage(s string){c.mu.Lock();c.status=s;c.mu.Unlock()}
func invalidDeviceError(err error)bool{e,ok:=err.(*remoteError);return ok&&(e.code=="invalid_key"||e.code=="owner_required")}
func restoreDevice()error{
 token,err:=loadDeviceToken();if err!=nil{_ = os.Remove(devicePath());return &remoteError{"invalid_key","Войдите через DROPSO, чтобы подключить аккаунт",false}}
 err=connectWithKey(token);if invalidDeviceError(err){_ = os.Remove(devicePath())};return err
}
func authorizeDevice()error{
 if hasDeviceToken(){err:=restoreDevice();if err==nil{return nil};if !invalidDeviceError(err){return err}}
 d,err:=remote("/api/connect/pair/begin","",map[string]any{});if err!=nil{return err}
 id,_:=d["id"].(string);proof,_:=d["proof"].(string)
 if !validDeviceToken.MatchString(id)||!validDeviceToken.MatchString(proof){return fmt.Errorf("Некорректный ответ авторизации")}
 deviceMessage("Код устройства: "+id[len(id)-6:]+" · Подтвердите в браузере")
 openBrowser(site+"/connect/pair#"+id)
 deadline:=time.Now().Add(5*time.Minute)
 for time.Now().Before(deadline){
  time.Sleep(2*time.Second)
  result,e:=remote("/api/connect/pair/finish",proof,map[string]any{"id":id})
  if e!=nil{if re,ok:=e.(*remoteError);ok&&re.retry{continue};return fmt.Errorf("Подключение не подтверждено. Повторите вход.")}
  if result["status"]=="pending"{continue}
  token,_:=result["token"].(string);if result["status"]!="approved"||!validDeviceToken.MatchString(token){return fmt.Errorf("Некорректный ответ авторизации")}
  if err=connectWithKey(token);err!=nil{return err}
  if err=saveDeviceToken(token);err!=nil{c.disconnectAndWait();return fmt.Errorf("Не удалось защитить данные входа Windows")}
  return nil
 }
 return fmt.Errorf("Время подтверждения истекло. Нажмите «Войти через DROPSO» снова.")
}
func forgetDevice()error{
 token,session:=c.detach();if token==""{token,_=loadDeviceToken()}
 if err:=os.Remove(devicePath());err!=nil&&!os.IsNotExist(err){return fmt.Errorf("Не удалось удалить локальные данные входа")}
 if validDeviceToken.MatchString(strings.TrimSpace(token)){if _,err:=remote("/api/connect/device/revoke",token,map[string]any{});err!=nil{if session!=""{_,_=remote("/api/connect/stop",token,map[string]any{"session":session})};if !invalidDeviceError(err){return fmt.Errorf("Локальный вход удалён. Отзовите доступ устройства в браузере, если сервер недоступен.")}}}
 return nil
}
