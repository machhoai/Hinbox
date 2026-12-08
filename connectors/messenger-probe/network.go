package main

import (
	"context"
	"errors"
	"net"
	"net/http"
	"sync"
	"time"
)

// Drops only connections owned by this probe; never changes the OS network.
type faultDialer struct {
	mutex       sync.Mutex
	offline     bool
	connections map[*trackedConnection]bool
	mediaOnce   sync.Once
	mediaClient *http.Client
}
type trackedConnection struct {
	net.Conn
	owner *faultDialer
}

func newFaultDialer() *faultDialer { return &faultDialer{connections: map[*trackedConnection]bool{}} }
func (c *trackedConnection) Close() error {
	c.owner.mutex.Lock()
	delete(c.owner.connections, c)
	c.owner.mutex.Unlock()
	return c.Conn.Close()
}
func (d *faultDialer) Dial(network, address string) (net.Conn, error) {
	return d.DialContext(context.Background(), network, address)
}
func (d *faultDialer) DialContext(ctx context.Context, network, address string) (net.Conn, error) {
	d.mutex.Lock()
	offline := d.offline
	d.mutex.Unlock()
	if offline {
		return nil, errors.New("g0_injected_network_outage")
	}
	conn, err := (&net.Dialer{Timeout: 15 * time.Second}).DialContext(ctx, network, address)
	if err != nil {
		return nil, err
	}
	wrapped := &trackedConnection{Conn: conn, owner: d}
	d.mutex.Lock()
	defer d.mutex.Unlock()
	if d.offline {
		conn.Close()
		return nil, errors.New("g0_injected_network_outage")
	}
	d.connections[wrapped] = true
	return wrapped, nil
}
func (d *faultDialer) setOffline(value bool) int {
	d.mutex.Lock()
	d.offline = value
	connections := []*trackedConnection{}
	if value {
		for conn := range d.connections {
			connections = append(connections, conn)
		}
	}
	d.mutex.Unlock()
	for _, conn := range connections {
		conn.Close()
	}
	return len(connections)
}
