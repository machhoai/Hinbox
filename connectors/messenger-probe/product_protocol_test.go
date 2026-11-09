package main

import (
	"bytes"
	"encoding/json"
	"testing"
)

func TestProductProtocolUsesItsDedicatedWriter(t *testing.T) {
	var output bytes.Buffer
	host := &productHost{protocol: &output}
	host.write(map[string]any{"kind": "heartbeat"})
	var frame map[string]any
	if err := json.Unmarshal(output.Bytes(), &frame); err != nil {
		t.Fatal(err)
	}
	if frame["kind"] != "heartbeat" || frame["version"] != float64(2) {
		t.Fatal("protocol frame did not use the dedicated stream")
	}
}
