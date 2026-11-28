"""Build docs/data.js for the panel demo from the fake CSV (all people are fictional)."""
import csv, json, random
random.seed(7)
rows = list(csv.DictReader(open("requests_fake.csv")))
num = lambda x: float(x) if x not in ("", None) else None
def clean(r):
    d = {k: r[k] for k in ("request_id","received_at","sla_due","participant_id","first_name","last_name","email","plan_name","vesting_rule","request_type","employment_status","delivery_method","bank_name","routing_number","expected_verdict","expected_issues")}
    for k in ("age","years_of_service","employee_balance","employer_balance","vested_pct_employer","outstanding_loan","max_available","amount_requested","w4r_withholding_pct"):
        d[k] = num(r[k])
    return d
reqs = [clean(r) for r in rows]
today = reqs[:24]  # "today's report"
people = {}
for r in reqs:
    people.setdefault(r["participant_id"], {
        "id": r["participant_id"], "name": f'{r["first_name"]} {r["last_name"]}', "email": r["email"],
        "plan": r["plan_name"], "status": r["employment_status"],
        "term_date": "2025-%02d-%02d" % (random.randint(1, 12), random.randint(1, 28)) if r["employment_status"] == "terminated" else None,
        "balance": round((r["employee_balance"] or 0) + (r["employer_balance"] or 0), 2), "age": r["age"],
    })
topics = [("loan", "asked how much they can borrow and the repayment schedule"),
          ("rollover", "wants to roll the balance into an IRA and asked for wire instructions"),
          ("hardship", "asked about a hardship withdrawal for medical bills and which documents are needed"),
          ("login", "could not log in because of the authenticator app (MFA reset)"),
          ("distribution", "left the company and wants a cash distribution by direct deposit")]
plist = list(people.values())
calls = []
for i in range(8):
    p = random.choice(plist); t = random.choice(topics)
    calls.append({"ticket": f"TKT-{900100 + i*7}", "time": f"{9 + i}:{random.choice(['05','18','32','47'])} AM" if i < 3 else f"{i - 2}:{random.choice(['05','18','32','47'])} PM",
                  "caller": p["name"], "ppt": p["id"], "plan": p["plan"], "topic": t[0],
                  "summary": f'{p["name"].split()[0]} called and {t[1]}. Identity verified with last 4 + date of birth.',
                  "match": random.choice(["likely", "likely", "likely", "not_sure"])})
forms = ["Separation of Service Distribution", "Hardship Withdrawal", "Loan Request", "In-Service Withdrawal", "Incoming Rollover", "EACA Refund"]
rs = []
for i in range(12):
    p = random.choice(plist)
    signer = random.choice(["participant", "participant", "participant", "approver"])
    issues = random.sample(["W-4R line 2 blank → write Default (20%)", "Amount above max → process at max", "Routing has 8 digits (must be 9)",
                            "Name on form incomplete → cover with admin name", "Direct deposit checked but bank blank → mail check",
                            "Employer money 40% vested per schedule (AT shows 100%)"], k=random.choice([0, 1, 1, 2]))
    rs.append({"ticket": f"TKT-{901000 + i*13}", "created_h": random.randint(2, 30), "doc": random.choice(forms),
               "ppt": p["id"], "name": p["name"], "plan": p["plan"], "status": p["status"], "signer": signer, "issues": issues})
rs.sort(key=lambda x: -x["created_h"])
open("data.js", "w").write("window.DEMO = " + json.dumps({"today": today, "all": reqs, "people": plist, "calls": calls, "rs": rs}, indent=0) + ";\n")
print(len(today), len(plist), len(calls), len(rs))
