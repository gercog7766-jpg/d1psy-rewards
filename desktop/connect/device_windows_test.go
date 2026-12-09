//go:build windows

package main

import (
 "bytes"
 "os"
 "strings"
 "testing"
)
func TestDeviceDPAPI(t *testing.T){
 raw:=[]byte(strings.Repeat("x",43))
 protected,err:=protectDevice(raw);if err!=nil{t.Fatal(err)}
 if bytes.Contains(protected,raw){t.Fatal("credential stored unencrypted")}
 decrypted,err:=unprotectDevice(protected);if err!=nil{t.Fatal(err)}
 if !bytes.Equal(raw,decrypted){t.Fatal("credential round trip mismatch")}
 protected[len(protected)-1]^=1
 if _,err=unprotectDevice(protected);err==nil{t.Fatal("modified credential decrypted")}
}
func TestDeviceFileUsesDPAPI(t *testing.T){
 t.Setenv("APPDATA",t.TempDir())
 token:=strings.Repeat("b",43)
 if err:=saveDeviceToken(token);err!=nil{t.Fatal(err)}
 data,err:=os.ReadFile(devicePath());if err!=nil{t.Fatal(err)}
 if bytes.Contains(data,[]byte(token)){t.Fatal("token stored as plaintext")}
 if saved,err:=loadDeviceToken();err!=nil||saved!=token{t.Fatalf("saved device unreadable: %v",err)}
}
