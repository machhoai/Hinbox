package main

import (
	"encoding/json"
	"go.mau.fi/whatsmeow/proto/waMediaTransport"
	"google.golang.org/protobuf/proto"
	"testing"
)

func TestHistoryDescriptorDropsInlineThumbnailAndPreservesDownloadKeys(t *testing.T) {
	original := &waMediaTransport.WAMediaTransport{
		Integral:  &waMediaTransport.WAMediaTransport_Integral{DirectPath: proto.String("/synthetic"), MediaKey: []byte{1, 2, 3}, FileSHA256: []byte{4, 5}},
		Ancillary: &waMediaTransport.WAMediaTransport_Ancillary{Mimetype: proto.String("image/jpeg"), FileLength: proto.Uint64(123), Thumbnail: &waMediaTransport.WAMediaTransport_Ancillary_Thumbnail{JPEGThumbnail: make([]byte, 100000)}},
	}
	compact := downloadTransport(original)
	encoded, err := json.Marshal(compact)
	if err != nil || len(encoded) > 65536 {
		t.Fatal("descriptor still oversized")
	}
	if !proto.Equal(original.Integral, compact.Integral) || compact.GetAncillary().GetFileLength() != 123 || compact.GetAncillary().GetMimetype() != "image/jpeg" {
		t.Fatal("download metadata changed")
	}
	if len(original.GetAncillary().GetThumbnail().GetJPEGThumbnail()) != 100000 {
		t.Fatal("mutated original")
	}
	_ = downloadTransport(&waMediaTransport.WAMediaTransport{})
}
