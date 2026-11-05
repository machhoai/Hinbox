import unittest,sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[2]/'scripts/g35'))
from mapped_plan import prepare_mapped

def tlv(tag,data):return tag.to_bytes(4,'big')+len(data).to_bytes(4,'big')+data
class MappedPlanTest(unittest.TestCase):
    def identity(self):return {'version':1,'method':'znoise-reverse-verified','ownId':'100','ownShort':'10','users':{'10':'100','20':'300','40':'400'},'groups':{'30':'200'},'profiles':{'300':'Peer','400':'Peer'},'titles':{'200':'Group'},'missing':[]}
    def row(self):return {'kind':'user','shortThread':'20','SenderId':20,'CliMsgId':1,'GlbMsgId':1000,'TimeStamp':100,'TTL':0,'MsgType':0,'MsgContent':'fixture','BinNet':tlv(5,tlv(30,bytes(4)))}
    def test_maps_real_sender_and_conversation_without_merging_equal_names(self):
        rows=[self.row(),self.row()|{'shortThread':'40','SenderId':10}]
        messages,archive,_,_=prepare_mapped(rows,self.identity(),'100','10',{'threads':{},'senders':{}})
        self.assertEqual(len(messages),2);self.assertEqual(archive,[])
        self.assertEqual(messages[0]['threadId'],'300');self.assertEqual(messages[1]['threadId'],'400')
        self.assertTrue(messages[1]['selfSent']);self.assertEqual(messages[1]['senderSource'],'zalo:100')
    def test_conflicting_anchor_or_wrong_owner_fails_before_inbox_write(self):
        with self.assertRaises(ValueError):prepare_mapped([self.row()],self.identity(),'100','10',{'threads':{('user','20'):'wrong'},'senders':{}})
        with self.assertRaises(ValueError):prepare_mapped([self.row()],self.identity(),'999','10',{'threads':{},'senders':{}})
    def test_expiring_content_stays_redacted_and_unstable_ids_are_local_only(self):
        rows=[self.row()|{'TTL':1,'MsgContent':'must stay expired'},self.row()|{'GlbMsgId':0}]
        messages,archive,_,_=prepare_mapped(rows,self.identity(),'100','10',{'threads':{},'senders':{}})
        self.assertEqual(len(messages),2);self.assertEqual(archive,[])
        self.assertNotIn('must stay expired',messages[0]['body'])
        self.assertTrue(messages[1]['sourceId'].startswith('mobile-local:'))
        self.assertEqual(messages[1]['body'],'fixture')
    def test_historical_mobile_sender_namespace_is_never_remote_anchor_evidence(self):
        from correlate import correlate
        rows=[self.row(),self.row()|{'GlbMsgId':1001}]
        refs=[{'sourceId':str(r['GlbMsgId']),'sourceTime':100,'kind':'user','threadId':'300','sender':'mobile:20','body':'fixture','selfSent':False}for r in rows]
        result=correlate(rows,refs,'100')
        self.assertNotIn('mobile:20',result['senders'].values())
if __name__=='__main__':unittest.main()
