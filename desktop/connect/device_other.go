//go:build !windows

package main
import "fmt"
func protectDevice([]byte)([]byte,error){return nil,fmt.Errorf("Windows DPAPI required")}
func unprotectDevice([]byte)([]byte,error){return nil,fmt.Errorf("Windows DPAPI required")}
