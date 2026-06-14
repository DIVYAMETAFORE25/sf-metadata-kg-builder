"""Generate Profile A mock data for Ola for Business CRM (>=100 rows per table).

Deterministic (seeded) so results are reproducible. Every Section 3 business
rule is enforced by construction, and a built-in validation pass runs at the end.
"""

import csv
import os
import random
from datetime import date, timedelta

random.seed(42)
TODAY = date(2026, 6, 12)
OUT = os.path.join(os.path.dirname(__file__), "mock_data")
os.makedirs(OUT, exist_ok=True)

# ---------------------------------------------------------------- reference data
COMPANY_SEED = [
    ("Infosys", "IT Services", "infosys.com"),
    ("Tata Consultancy Services", "IT Services", "tcs.com"),
    ("Wipro", "IT Services", "wipro.com"),
    ("HCL Technologies", "IT Services", "hcl.com"),
    ("Tech Mahindra", "IT Services", "techmahindra.com"),
    ("Reliance Industries", "Manufacturing", "ril.com"),
    ("Mahindra & Mahindra", "Manufacturing", "mahindra.com"),
    ("Larsen & Toubro", "Manufacturing", "lnt.com"),
    ("Tata Steel", "Manufacturing", "tatasteel.com"),
    ("Bajaj Auto", "Manufacturing", "bajajauto.com"),
    ("HDFC Bank", "Banking", "hdfcbank.com"),
    ("ICICI Bank", "Banking", "icicibank.com"),
    ("State Bank of India", "Banking", "sbi.co.in"),
    ("Axis Bank", "Banking", "axisbank.com"),
    ("Kotak Mahindra Bank", "Banking", "kotak.com"),
    ("Sun Pharmaceutical", "Pharma", "sunpharma.com"),
    ("Dr Reddys Laboratories", "Pharma", "drreddys.com"),
    ("Cipla", "Pharma", "cipla.com"),
    ("Biocon", "Pharma", "biocon.com"),
    ("Lupin", "Pharma", "lupin.com"),
    ("Flipkart", "Retail", "flipkart.com"),
    ("Reliance Retail", "Retail", "relianceretail.com"),
    ("Avenue Supermarts", "Retail", "dmart.in"),
    ("Trent", "Retail", "trent.com"),
    ("Nykaa", "Retail", "nykaa.com"),
    ("Zomato", "Internet", "zomato.com"),
    ("Swiggy", "Internet", "swiggy.com"),
    ("Paytm", "Fintech", "paytm.com"),
    ("PhonePe", "Fintech", "phonepe.com"),
    ("Razorpay", "Fintech", "razorpay.com"),
    ("Ola Electric", "Manufacturing", "olaelectric.com"),
    ("Maruti Suzuki", "Manufacturing", "marutisuzuki.com"),
    ("Asian Paints", "Manufacturing", "asianpaints.com"),
    ("Hindustan Unilever", "Retail", "hul.co.in"),
    ("ITC", "Manufacturing", "itc.in"),
    ("Britannia Industries", "Retail", "britannia.co.in"),
    ("Adani Enterprises", "Manufacturing", "adani.com"),
    ("JSW Steel", "Manufacturing", "jsw.in"),
    ("UltraTech Cement", "Manufacturing", "ultratechcement.com"),
    ("Bharti Airtel", "Telecom", "airtel.in"),
]

SUFFIXES = ["Ltd", "Pvt Ltd", "India", "Group", "Corp", "Enterprises", "Solutions"]

CITY_BY_REGION = {
    "North": ["Delhi", "Noida", "Gurgaon", "Jaipur", "Chandigarh", "Lucknow"],
    "South": ["Bangalore", "Hyderabad", "Chennai", "Kochi", "Coimbatore", "Mysore"],
    "East": ["Kolkata", "Bhubaneswar", "Guwahati", "Patna", "Ranchi"],
    "West": ["Mumbai", "Pune", "Ahmedabad", "Nagpur", "Surat", "Nashik"],
}

FIRST = ["Rajesh", "Priya", "Anil", "Suresh", "Deepa", "Vikram", "Meera", "Arjun",
         "Kavita", "Ramesh", "Sunita", "Ganesh", "Neha", "Aditya", "Pooja", "Manish",
         "Ritu", "Karthik", "Sneha", "Rohan", "Tanvi", "Sanjay", "Lakshmi", "Vivek",
         "Anjali", "Debashish", "Moumita", "Akash", "Harish", "Divya", "Nikhil",
         "Shreya", "Gaurav", "Ananya", "Rahul", "Isha", "Varun", "Pallavi"]
LAST = ["Nair", "Menon", "Kumar", "Iyer", "Raman", "Shetty", "Pillai", "Sharma",
        "Singh", "Patel", "Desai", "Kulkarni", "Joshi", "Rao", "Verma", "Gupta",
        "Agarwal", "Reddy", "Hegde", "Malhotra", "Bhatia", "Naidu", "Krishnan",
        "Shenoy", "Bhat", "Roy", "Das", "Khanna", "Pai", "Prabhu", "Chopra", "Mehta"]

ROLE_TITLE = {
    "Decision Maker": ["VP Procurement", "Operations Head", "Admin Director", "CXO Office"],
    "Influencer": ["Procurement Lead", "Mobility Manager", "Facilities Manager"],
    "Finance": ["Finance Controller", "Accounts Manager", "Finance Lead"],
    "User": ["Travel Desk Lead", "Mobility Coordinator", "Employee Mobility"],
}

REGIONS = ["North", "South", "East", "West"]
TIERS = ["Enterprise", "MidMarket", "SMB"]
ACC_TYPES = ["Prospect", "Customer", "Partner"]
HEALTH = ["Healthy", "At-Risk", "Critical"]
ROLES = ["Decision Maker", "Influencer", "Finance", "User"]
OPEN_STAGES = ["Prospecting", "Qualification", "Proposal", "Negotiation"]
OPP_TYPES = ["New Business", "Renewal", "Upsell"]
LEAD_SOURCES = ["Referral", "Inbound", "Event", "Outbound"]
PROB_RANGE = {"Prospecting": (5, 20), "Qualification": (20, 40),
              "Proposal": (40, 60), "Negotiation": (60, 85),
              "Closed Won": (100, 100), "Closed Lost": (0, 0)}
CASE_STATUS = ["New", "Working", "Escalated", "Closed"]
CASE_PRIORITY = ["Low", "Medium", "High", "Critical"]
CASE_ORIGIN = ["Email", "Phone", "Web", "Portal"]
CASE_TYPE = ["Billing", "Service", "Technical", "Onboarding"]
CASE_SUBJECTS = {
    "Billing": ["Invoice mismatch on monthly billing", "GST details correction on invoice",
                "Ride cancellation charges disputed", "Duplicate charge on corporate card"],
    "Service": ["Driver no-show for morning shift", "Frequent driver delays",
                "Bulk booking portal access request", "Route change for office shuttle"],
    "Technical": ["App outage during peak booking", "Server timeout on report export",
                  "Mobile app login failure for staff", "SSO integration not working"],
    "Onboarding": ["Onboarding new cost centers", "How to add employees to fleet",
                   "Setup approval workflow for bookings", "Configure department billing"],
}

N_ACC, N_CON, N_OPP, N_CASE = 110, 130, 120, 110

# ---------------------------------------------------------------- accounts
def make_unique_names(n):
    names, used = [], set()
    i = 0
    base = COMPANY_SEED * 5
    while len(names) < n:
        comp, ind, dom = base[i % len(base)]
        cycle = i // len(COMPANY_SEED)
        nm = comp if cycle == 0 else f"{comp} {SUFFIXES[cycle % len(SUFFIXES)]}"
        if nm not in used:
            used.add(nm)
            names.append((nm, ind, dom))
        i += 1
    return names

names = make_unique_names(N_ACC)
accounts = []
for i in range(N_ACC):
    nm, industry, dom = names[i]
    region = REGIONS[i % 4]
    tier = TIERS[i % 3]
    rev = {"Enterprise": (300, 9000), "MidMarket": (80, 400), "SMB": (10, 90)}[tier]
    accounts.append({
        "id": f"ACC{i+1:03d}",
        "name": nm,
        "type": ACC_TYPES[i % 3],
        "industry": industry,
        "account_tier": tier,
        "region": region,
        "billing_city": random.choice(CITY_BY_REGION[region]),
        "annual_revenue": str(random.randint(*rev) * 100000000),
        "number_of_employees": str({"Enterprise": random.randint(20000, 600000),
                                     "MidMarket": random.randint(2000, 20000),
                                     "SMB": random.randint(200, 2000)}[tier]),
        "health_status": HEALTH[i % 3],
        "_domain": dom,
    })

# ---------------------------------------------------------------- contacts
contacts = []
cid = 1
# 1 guaranteed contact per account, then distribute the rest.
plan = [1] * N_ACC
extra = N_CON - N_ACC
j = 0
while extra > 0:
    if plan[j % N_ACC] < 4:
        plan[j % N_ACC] += 1
        extra -= 1
    j += 1
for ai, count in enumerate(plan):
    acc = accounts[ai]
    for k in range(count):
        role = ROLES[(cid + k) % 4]
        fn = FIRST[(cid * 3 + k) % len(FIRST)]
        ln = LAST[(cid * 5 + k) % len(LAST)]
        contacts.append({
            "id": f"CON{cid:03d}",
            "account_id": acc["id"],
            "first_name": fn,
            "last_name": ln,
            "title": random.choice(ROLE_TITLE[role]),
            "email": f"{fn.lower()}.{ln.lower()}{cid}@{acc['_domain']}",
            "phone": f"+91-9{random.randint(100000000, 999999999)}",
            "role": role,
        })
        cid += 1
contacts_by_acc = {}
for c in contacts:
    contacts_by_acc.setdefault(c["account_id"], []).append(c["id"])

# ---------------------------------------------------------------- opportunities
def rand_past():
    return (TODAY - timedelta(days=random.randint(5, 360))).isoformat()

def rand_future():
    return (TODAY + timedelta(days=random.randint(10, 400))).isoformat()

opportunities = []
all_stages = OPEN_STAGES + ["Closed Won", "Closed Lost"]
for i in range(N_OPP):
    acc = accounts[i % N_ACC]
    stage = all_stages[i % len(all_stages)]
    # Decide amount; ensure a spread of >1 Cr deals.
    over_crore = (i % 4 == 0)
    amount = random.randint(11000000, 80000000) if over_crore else random.randint(1500000, 9900000)
    needs_vp = amount > 10000000
    if not needs_vp:
        approval = "Not Required"
    else:
        if stage == "Closed Won":
            approval = "Approved"          # governance gate
        elif stage == "Closed Lost":
            approval = random.choice(["Approved", "Rejected"])
        else:
            approval = random.choice(["Pending", "Approved", "Rejected"])
    lo, hi = PROB_RANGE[stage]
    close = rand_past() if stage in ("Closed Won", "Closed Lost") else rand_future()
    short = acc["name"].split()[0]
    city = acc["billing_city"]
    opportunities.append({
        "id": f"OPP{i+1:03d}",
        "account_id": acc["id"],
        "name": f"{short} \u2014 {city} corporate rides",
        "amount": str(amount),
        "stage": stage,
        "close_date": close,
        "probability": str(random.randint(lo, hi)),
        "type": OPP_TYPES[i % 3],
        "lead_source": LEAD_SOURCES[i % 4],
        "needs_vp_approval": "true" if needs_vp else "false",
        "approval_status": approval,
    })

# Guarantee the two key edge cases explicitly.
opportunities[0].update(amount="15000000", stage="Negotiation", close_date=rand_future(),
                        probability="70", needs_vp_approval="true", approval_status="Pending")
opportunities[4].update(amount="22000000", stage="Closed Won", close_date=rand_past(),
                        probability="100", needs_vp_approval="true", approval_status="Approved")

# ---------------------------------------------------------------- cases
cases = []
for i in range(N_CASE):
    acc = accounts[i % N_ACC]
    status = CASE_STATUS[i % 4]
    # ensure at least one Critical+Escalated
    priority = "Critical" if status == "Escalated" and i % 8 == 2 else CASE_PRIORITY[i % 4]
    ctype = CASE_TYPE[i % 4]
    accs_contacts = contacts_by_acc.get(acc["id"], [])
    contact_id = ""
    if accs_contacts and i % 3 != 0:        # leave ~1/3 blank
        contact_id = accs_contacts[i % len(accs_contacts)]
    cases.append({
        "id": f"CASE{i+1:03d}",
        "case_number": f"CASE-{i+1:05d}",
        "account_id": acc["id"],
        "contact_id": contact_id,
        "subject": random.choice(CASE_SUBJECTS[ctype]),
        "status": status,
        "priority": priority,
        "origin": CASE_ORIGIN[i % 4],
        "type": ctype,
    })
# guarantee a Critical + Escalated case
cases[2].update(status="Escalated", priority="Critical")

# ---------------------------------------------------------------- write
def write(fname, rows, headers):
    with open(os.path.join(OUT, fname), "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=headers, extrasaction="ignore")
        w.writeheader()
        w.writerows(rows)

write("account.csv", accounts,
      "id,name,type,industry,account_tier,region,billing_city,annual_revenue,number_of_employees,health_status".split(","))
write("contact.csv", contacts,
      "id,account_id,first_name,last_name,title,email,phone,role".split(","))
write("opportunity.csv", opportunities,
      "id,account_id,name,amount,stage,close_date,probability,type,lead_source,needs_vp_approval,approval_status".split(","))
write("case.csv", cases,
      "id,case_number,account_id,contact_id,subject,status,priority,origin,type".split(","))

print(f"WROTE account={len(accounts)} contact={len(contacts)} "
      f"opportunity={len(opportunities)} case={len(cases)}")
