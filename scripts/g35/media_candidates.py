"""Select a few descriptor samples for byte validation, without emitting URLs."""
from collections import Counter
import json
import sys
from dataset import load_run,databases
from inspect_transfer import protect_json
from decode import decode
root,key,entries,body=load_run(sys.argv[1])
samples={};counts=Counter()
for name,db in databases(entries,body):
    for row in db.execute('SELECT * FROM ChatContent ORDER BY TimeStamp DESC'):
        try:
            decoded=decode(row)
            counts[decoded['contentType']]+=1
            kind=decoded['contentType']
            if decoded['attachments'] and len(samples.get(kind,[]))<3:
                samples.setdefault(kind,[]).append(decoded['attachments'][0])
        except ValueError as error:
            counts[str(error)]+=1
(root/'media-candidates.dpapi').write_text(protect_json({'version':1,'ownId':key['ownId'],'samples':samples}),encoding='utf8')
evidence={'decoded':dict(counts),'candidate_samples':{kind:len(rows)for kind,rows in samples.items()},'media_downloaded':False,'imported':False}
(root/'decode-evidence.json').write_text(json.dumps(evidence,indent=2),encoding='utf8')
print(json.dumps(evidence))
