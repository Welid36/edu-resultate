import json
import threading
import unittest
from urllib.request import urlopen
from urllib.error import HTTPError
from unittest.mock import patch
from api.results import Results, FIELDS, database
from preview import ROOT, Preview, ThreadingHTTPServer


def sample():
    dicts = {k: [["A", "A"], ["B", "B"]] for k in ("wilaya", "serie", "etab", "centre")}
    dicts["decision"] = ["Ajourné", "Admis"]
    rows = [[0, 0, 0, 0, "أحمد", "Émile", i, grade, int(i != 4)]
            for i, grade in enumerate([18, 18, 14, 13, 19] + [11]*14)]
    rows[3][0] = 1
    rows[-1][1] = 1
    return Results(dict(dicts=dicts, cols=FIELDS, rows=rows))


class Portal(unittest.TestCase):
    def setUp(self):
        self.db = sample()

    def test_ties_and_scope(self):
        def ranks(q):
            return [x and x["rank"] for x in self.db.search(q=q, filters={})["rows"][0][-4:]]
        self.assertEqual(ranks("٠٠٠٠١"), [1]*4)
        self.assertEqual(ranks("2"), [3]*4)
        self.assertEqual(ranks("3"), [4, 1, 4, 4])
        self.assertEqual(ranks("4"), [None]*4)
        self.assertEqual(ranks("18"), [1]*4)
        self.assertEqual([r[-1] for r in self.db.top["rows"]], [18,18,14,11])
        self.assertEqual(self.db.search("2",filters={})["rows"][0][3],["A","A"])
        self.assertEqual(self.db.search("2",filters={})["rows"][0][8],"Admis")

    def test_pagination_and_filters(self):
        for q in ("احمد", "emile"):
            hits = self.db.search(q, "name", {"serie":0})
            self.assertEqual((hits["total"],len(hits["rows"])), (18,15))
            self.assertTrue(all(r[7:] == [None,None] for r in hits["rows"]))
            self.assertEqual(len(self.db.search(q,"name",{"serie":0},1)["rows"]),3)
        self.assertEqual(self.db.search("3",filters={"wilaya":0})["total"],0)
        self.assertEqual(self.db.search(filters={"wilaya":1})["rows"][0][-4]["rank"],4)
        with self.assertRaises(ValueError):
            self.db.search(filters={})

    def test_summary(self):
        summary = self.db.summary
        self.assertEqual(sum(row[3] for row in summary["rows"]),19)
        self.assertEqual(sum(row[4] for row in summary["rows"]),18)
        self.assertNotIn("Émile",json.dumps(summary,ensure_ascii=False))

    def test_compact_snapshot_matches_original(self):
        # Compare the same source before and after removing unused columns.
        for cycle in ("regular", "session"):
            if not (ROOT / "private" / ("results.json" if cycle == "regular" else "output.json")).exists():
                self.skipTest("private snapshots unavailable")
            original = database(cycle)
            compact = Results({
                "cols": FIELDS,
                "dicts": original.dicts,
                "rows": [[row[original.c[k]] for k in FIELDS] for row in original.rows],
            })
            self.assertTrue(original.summary == compact.summary)
            self.assertTrue(original.top == compact.top)
            self.assertTrue(all(original.detail(row) == compact.detail(compact.by_number[key])
                                for key, row in original.by_number.items()))

    def test_private_files(self):
        server = ThreadingHTTPServer(("127.0.0.1",0),Preview)
        self.addCleanup(server.server_close)
        with patch("api.results.database",return_value=self.db):
            threading.Thread(target=server.serve_forever,daemon=True).start()
            self.addCleanup(server.shutdown)
            base = "http://127.0.0.1:%d/" % server.server_port
            for path in ("data/results.xlsx","private/results.json",".git/config","results-system-V2/index.html"):
                with self.assertRaises(HTTPError) as error:
                    urlopen(base+path)
                self.assertEqual(error.exception.code,404)
            from urllib.request import Request
            request = Request(base+"api/results",b'{"q":"1","filters":{}}',{"Content-Type":"application/json"})
            with urlopen(request) as r:
                self.assertIn("no-store",r.headers["Cache-Control"])
                self.assertEqual(json.load(r)["total"],1)

    @unittest.skipUnless((ROOT/"private/results.json").exists(),"private snapshots unavailable")
    def test_snapshots(self):
        for cycle,total,passed in [("regular",64532,8188),("session",6639,5474)]:
            db = database(cycle)
            self.assertEqual(len(db.by_number),total)
            self.assertEqual(db.summary["passed"],passed)
            self.assertEqual(sum(r[4] for r in db.summary["rows"]),passed)
            self.assertLess(len(json.dumps(db.summary,ensure_ascii=False).encode()),80000)
            self.assertNotIn("numbac", db.top["cols"])
            self.assertNotIn("centre", db.summary["dicts"])
            self.assertLess(len(json.dumps(db.top,ensure_ascii=False).encode()), 8000)
