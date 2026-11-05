"""Conservative account-scoped identity correlations; names are labels only."""
from collections import defaultdict


def append_anchor(anchors, anchor, limit=64):
    """A bounded proof remains reusable after thousands of historical imports."""
    if len(anchors)<limit and all(a['sourceId']!=anchor['sourceId']for a in anchors):
        anchors.append(anchor)


def correlate(mobile_rows, references, own_id, minimum=2):
    def remote_sender(ref):
        value=str(ref.get('sender')or'')
        # Previously imported mobile IDs are not independent web-ID evidence.
        if value.startswith('mobile:'):return ''
        return value.removeprefix('zalo:')
    index = defaultdict(list)
    for reference in references:
        index[(str(reference["sourceId"]), reference["sourceTime"], reference["kind"])].append(reference)
    thread_votes = defaultdict(lambda: defaultdict(set))
    sender_votes = defaultdict(lambda: defaultdict(set))
    anchors = []
    for row in mobile_rows:
        source = str(row["GlbMsgId"])
        if source in ["0", "", "-1"]:
            continue
        candidates = index.get((source, row["TimeStamp"], row["kind"]), [])
        # One global ID can occur in multiple conversations. Never pick the first.
        identities = {(r["threadId"], remote_sender(r), bool(r["selfSent"])) for r in candidates}
        if len(identities) != 1:
            continue
        ref = candidates[0]
        if ref.get("cliMsgId") and str(row["CliMsgId"]) != str(ref["cliMsgId"]):
            continue
        # Verify literal text when both sources describe text; media uses ID/time.
        if row["MsgType"] == 0:
            text = ref.get("body", ref.get("content"))
            if not isinstance(text, str) or text != row["MsgContent"]:
                continue
        short_thread = row["shortThread"]
        thread_votes[(row["kind"], short_thread)][ref["threadId"]].add(source)
        sender = remote_sender(ref) or (own_id if ref["selfSent"] else "")
        if sender:
            sender_votes[str(row["SenderId"])][sender].add(source)
        anchors.append((row, ref))

    def unique(votes):
        result = {}
        reverse = defaultdict(set)
        for short, candidates in votes.items():
            if len(candidates) == 1:
                long, ids = next(iter(candidates.items()))
                if len(ids) >= minimum:
                    result[short] = long
                    reverse[long].add(short)
        # A source identity cannot silently map from two mobile identities.
        return {short: long for short, long in result.items() if len(reverse[long]) == 1}

    senders = unique(sender_votes)
    own_short = [short for short, long in senders.items() if long == own_id]
    if len(own_short) == 1:
        for row, ref in anchors:
            # For a direct received message, the other participant must be the
            # mobile conversation ID and must differ from the verified own ID.
            if row["kind"] == "user" and not ref["selfSent"] and str(row["SenderId"]) == row["shortThread"] and str(row["SenderId"]) != own_short[0]:
                sender_votes[str(row["SenderId"])][ref["threadId"]].add(str(row["GlbMsgId"]))
        senders = unique(sender_votes)
    return {"threads": unique(thread_votes), "senders": senders, "anchors": len(anchors),
        "thread_conflicts": sum(len(v)>1 for v in thread_votes.values()), "sender_conflicts": sum(len(v)>1 for v in sender_votes.values())}
