//go:build windows

package main

import (
 "fmt"
 "runtime"
 "syscall"
 "unsafe"
)

type dpapiBlob struct{size uint32; data *byte}
var crypt32=syscall.NewLazyDLL("crypt32.dll")
func dpapi(data []byte,protect bool)([]byte,error){
 if len(data)==0||len(data)>65536{return nil,fmt.Errorf("Invalid credential size")}
 in:=dpapiBlob{uint32(len(data)),&data[0]};out:=dpapiBlob{}
 name:="CryptUnprotectData";if protect{name="CryptProtectData"}
 // Current Windows user only, no UI prompt. Never use CRYPTPROTECT_LOCAL_MACHINE.
 ok,_,_:=crypt32.NewProc(name).Call(uintptr(unsafe.Pointer(&in)),0,0,0,0,1,uintptr(unsafe.Pointer(&out)))
 runtime.KeepAlive(data)
 if ok==0||out.data==nil||out.size==0{return nil,fmt.Errorf("Windows credential protection failed")}
 defer kernel32.NewProc("LocalFree").Call(uintptr(unsafe.Pointer(out.data)))
 if out.size>65536{return nil,fmt.Errorf("Invalid protected credential size")}
 raw:=unsafe.Slice(out.data,int(out.size));result:=append([]byte(nil),raw...);for i:=range raw{raw[i]=0};return result,nil
}
func protectDevice(data []byte)([]byte,error){return dpapi(data,true)}
func unprotectDevice(data []byte)([]byte,error){return dpapi(data,false)}
