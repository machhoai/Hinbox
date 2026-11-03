package main

import (
	"context"
	"net"
	"testing"
	"time"
)

func TestInjectedOutageClosesAndRejectsOnlyProbeConnections(t *testing.T) {
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer listener.Close()
	go func() {
		for {
			conn, e := listener.Accept()
			if e != nil {
				return
			}
			go func() { defer conn.Close(); buffer := make([]byte, 1); conn.Read(buffer) }()
		}
	}()
	gate := newFaultDialer()
	conn, err := gate.DialContext(context.Background(), "tcp", listener.Addr().String())
	if err != nil {
		t.Fatal(err)
	}
	if gate.setOffline(true) != 1 {
		t.Fatal("active probe socket not tracked")
	}
	conn.SetReadDeadline(time.Now().Add(time.Second))
	if _, err = conn.Read(make([]byte, 1)); err == nil {
		t.Fatal("socket survived outage")
	}
	if _, err = gate.Dial("tcp", listener.Addr().String()); err == nil {
		t.Fatal("offline dial succeeded")
	}
	gate.setOffline(false)
	resumed, err := gate.Dial("tcp", listener.Addr().String())
	if err != nil {
		t.Fatal(err)
	}
	resumed.Close()
}
