package main

import (
	"context"
	"go.mau.fi/whatsmeow/store/sqlstore"
	"testing"
)

func TestMemorySnapshotRoundTrip(t *testing.T) {
	ctx := context.Background()
	db, err := memoryDB(ctx, nil)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	container := sqlstore.NewWithDB(db, "sqlite", nil)
	if err = container.Upgrade(ctx); err != nil {
		t.Fatal(err)
	}
	if _, err = db.ExecContext(ctx, "CREATE TABLE canary(value TEXT); INSERT INTO canary VALUES ('private-canary')"); err != nil {
		t.Fatal(err)
	}
	snapshot, err := snapshotDB(ctx, db)
	if err != nil {
		t.Fatal(err)
	}
	restored, err := memoryDB(ctx, snapshot)
	if err != nil {
		t.Fatal(err)
	}
	defer restored.Close()
	var value string
	if err = restored.QueryRowContext(ctx, "SELECT value FROM canary").Scan(&value); err != nil {
		t.Fatal(err)
	}
	if value != "private-canary" {
		t.Fatal("snapshot mismatch")
	}
	var foreignKeys bool
	if err = restored.QueryRowContext(ctx, "PRAGMA foreign_keys").Scan(&foreignKeys); err != nil || !foreignKeys {
		t.Fatal("foreign keys disabled", err)
	}
}
