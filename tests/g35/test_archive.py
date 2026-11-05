import sys
import unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[2]/'scripts/g35'))
from archive_decode import archive_entry
from correlate import append_anchor


class ArchiveTest(unittest.TestCase):
    def test_large_prior_import_does_not_grow_mapping_proofs_past_native_limit(self):
        anchors=[]
        for i in range(5000):append_anchor(anchors,{'sourceId':str(i),'sourceTime':i,'bodyHash':'a'*64})
        self.assertEqual(len(anchors),64)
        self.assertEqual(len({a['sourceId']for a in anchors}),64)
    def row(self):
        return {'GlbMsgId':0,'TimeStamp':0,'TTL':1,'SenderId':123,'MsgType':0,'MsgContent':'expired private text','BinNet':b'', 'kind':'user','shortThread':'456'}

    def test_expiring_source_stays_redacted_and_local_identity_deterministic(self):
        row=self.row()
        a=archive_entry(row,'123')
        self.assertEqual(a,archive_entry(row,'123'))
        self.assertNotIn('expired private text',a['message']['body'])
        self.assertEqual(a['reason'],'EXPIRING_MESSAGE_EXCLUDED')
        self.assertEqual(a['message']['sourceTime'],0)
        self.assertTrue(a['message']['selfSent'])
        row['MsgContent']='different row'
        self.assertNotEqual(a['message']['sourceId'],archive_entry(row,'123')['message']['sourceId'])


if __name__=='__main__':unittest.main()
