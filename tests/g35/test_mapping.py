import sys
from pathlib import Path
import unittest
sys.path.insert(0,str(Path(__file__).resolve().parents[2]/'scripts/g35'))
from correlate import correlate
from decode import decode,safe_media_url
from tlv import fields

def row(source='1',time=100,short='123'):
    return {'GlbMsgId':source,'CliMsgId':'cli'+source,'TimeStamp':time,'kind':'group','shortThread':short,'SenderId':456,'MsgType':0,'MsgContent':'fixture'}
def reference(source='1',time=100,thread='existing'):
    return {'sourceId':source,'cliMsgId':'cli'+source,'sourceTime':time,'kind':'group','threadId':thread,'selfSent':False,'sender':'peer','body':'fixture'}
def tlv(tag,data):
    return tag.to_bytes(4,'big')+len(data).to_bytes(4,'big')+data

class MappingTests(unittest.TestCase):
    def test_requires_two_distinct_exact_message_anchors(self):
        self.assertFalse(correlate([row()],[reference()],'owner')['threads'])
        result=correlate([row(),row('2',200)],[reference(),reference('2',200)],'owner')
        self.assertEqual(result['threads'],{('group','123'):'existing'})
        wrong=reference('2',200);wrong['body']='different'
        self.assertFalse(correlate([row(),row('2',200)],[reference(),wrong],'owner')['threads'])
    def test_ambiguous_ids_and_reversed_collisions_are_excluded(self):
        refs=[reference(),reference('2',200)]
        refs.append(reference(thread='other-conversation'))
        self.assertFalse(correlate([row(),row('2',200)],refs,'owner')['threads'])
        source=[row(),row('2',200),row(short='789'),row('2',200,short='789')]
        self.assertFalse(correlate(source,[reference(),reference('2',200)],'owner')['threads'])
    def test_malformed_tlv_and_unsafe_media_are_rejected(self):
        for data in [b'\0',tlv(6,b'abc')[:-1],b'\0'*4+b'\xff'*4]:
            with self.assertRaises(ValueError):fields(data)
        for url in ['http://files.zalo.me/a','https://zalo.me.evil.test/a','https://user:pass@files.zalo.me/a','https://127.0.0.1/a']:
            with self.assertRaises(ValueError):safe_media_url(url)
    def test_text_and_descriptor_preserve_identity_without_resolving_paths(self):
        text=row()|{'TTL':0,'BinNet':tlv(5,tlv(30,bytes(4)))}
        self.assertEqual(decode(text)['body'],'fixture')
        photo=text|{'MsgType':4,'BinNet':text['BinNet']+tlv(6,tlv(48,b'https://files.zalo.me/opaque'))}
        result=decode(photo)
        self.assertEqual(result['contentType'],'image')
        self.assertEqual(result['mediaState'],'descriptor_unverified')
        self.assertNotIn('LocalPath',result)
        with self.assertRaises(ValueError):decode(text|{'TTL':3600})
        with self.assertRaises(ValueError):decode(text|{'GlbMsgId':0})

if __name__=='__main__':unittest.main()
