# Smart redact: matching iLovePDF's eight categories

iLovePDF's "smart redact" suggests eight kinds of detail: person names, company
names, SSNs and ID numbers, dates of birth, addresses, phones and emails,
account and policy numbers, and medical record numbers. It does this on its
servers: the PDF is uploaded and kept for up to two hours. Redacty does the same
job without the file leaving the device. This note covers what was added so
Redacty covers all eight, how it was measured, and what is still missing.

## What was added

| Category | Before | Now |
| --- | --- | --- |
| Person names | Indian name lists plus a small model, labelled "Name:" fields | Also global given-name and surname lists (US census frequency lists from zxcvbn, MIT), role labels (Patient, Member, Insured, Policyholder, Employee, Customer, Signature...), titles (Mr, Ms, Dr, Prof), "Dear ...", sign-offs ("Regards, ..."), email headers (From/To), "I, Name," and contract parties. Ambiguous words that are also English words (Will, Grace, Rose, Bill) need a second name word or a known first name. |
| Company names | Not detected | New category. Legal suffixes (Inc, Corp, LLC, LLP, Ltd, PLC, GmbH, Pvt Ltd, Pty...), organisation words (Bank, Hospital, Partners, Group, Holdings, University...), "Bank of X" forms and labelled fields (Employer, Insurer, Company). Product phrases like "Pet Insurance" or "Bank Statements" are left alone. |
| SSNs and ID numbers | SSN pattern, Indian IDs | Labelled SSN (any layout), ITIN, EIN, UK National Insurance, Canadian SIN (Luhn checked), driving licence, passport and generic "ID number" labels, shown in a new "ID number" category. |
| Dates of birth | Labelled dates | More label forms (Birth date, Birthday, Born) and date formats (ordinals, "the 3rd of May", month names with slashes, yyyy/mm/dd). |
| Addresses | Indian addresses checked against real PIN codes | Also US addresses (Town, ST ZIP), UK addresses (real postcode shapes) and street lines ("1200 Market Street, Suite 400"), walking back to the house number. |
| Phones and emails | Indian mobiles, emails | US/Canada numbers, international "+cc" numbers, national numbers with a leading 0, labelled phone/fax/mobile fields and obfuscated emails ("name at example dot com"). Shown as "Phone number". |
| Account and policy numbers | Bank, demat, folio, policy labels | Also US routing numbers (ABA checksum), UK sort codes, grouped account digits, claim, group, contract and member/card numbers. |
| Medical record numbers | Not separate | New category: MRN, patient ID, UHID, hospital/IP number labels, NHS numbers (mod 11 checked) and Medicare MBI. |

All of it is rules and word lists in `src/detect/`, so it runs in the browser
like the rest. The word lists are rebuilt by
`scripts/name-lists/build_global_names.py` from public npm packages (zxcvbn,
dictionary-en, popular-english-words).

## How it was measured

**New test documents** (`tests/scorecard/smartCorpus.ts`, `npm run score:smart`).
Eighteen templates of realistic documents (US discharge summaries, claim letters,
onboarding forms, UK referrals, Indian hospital bills and policies, email
threads, contracts, lab reports, insurance cards, HR letters, pharmacy labels,
court notices and more) filled with random fake values. Coverage counts every
letter and digit of a planted detail that ends up inside a suggestion. The
templates are split three ways:

- **Dev**: used while building.
- **Held-out**: looked at only to find mistakes, so not fully independent.
- **Blind**: written after the work was done. The first score is the honest one.

| Set | main recall | main precision | branch recall | branch precision |
| --- | --- | --- | --- | --- |
| Dev | 45.8% | 100% | 99.9% | 100% |
| Held-out | 38.8% | 95.4% | 100% | 98.0% |
| Blind, first score | 36.1% | | 84.3% | 97.6% |
| Blind, after one bug fix | | | 86.4% | 97.6% |

The one fix after the blind score was a general bug (an all-caps company line
ending in "LLC" was judged by its suffix), not a tweak for a template.

Blind recall by category on the branch: person names 99%, company names about
87%, ID numbers 75%, dates of birth 100%, addresses 80%, phones and emails 100%,
account numbers 53%, medical record numbers 33%.

**Public dataset.** The English test split of
`gretelai/synthetic_pii_finance_multilingual` (Apache-2.0, 2,891 documents)
was scored the same way. Its labels are noisy (many real names and companies
are not labelled), so treat it as a direction, and note it was also used to find
mistakes.

| Category | main | branch |
| --- | --- | --- |
| Person names | 18.6% | 53.5% |
| Company names | 6.3% | 54.2% |
| Addresses | 43.0% | 50.0% |
| Phones and emails | 40.2% | 83.4% |
| ID numbers | 52.4% | 71.2% |
| Account numbers | 58.1% | 62.7% |
| Dates of birth | 89.6% | 90.4% |

The share of suggestions that land on a labelled detail went from 52.8% to
67.6%. Most of the rest are real names and companies the dataset did not label.

**No new noise elsewhere.** The original Indian scorecard went from 94.1% to
95.2% recall with precision still 100%, and the repository's own docs produce
exactly the same number of suggestions as before.

## Costs

- Detection takes about 0.8 ms per document instead of 0.4 ms; a 275,000
  character page takes 147 ms instead of 79 ms.
- The detection chunk grows by about 76 KB gzipped (212 to 288 KB), mostly the
  name lists. It loads lazily, so the first page is unchanged.

## Known gaps

- Australian formats (VIC/NSW addresses, Medicare and provider numbers).
- Account numbers written in prose with no label ("your loan account number will be ...").
- Case numbers like "Case No. 2026-L-..." are suggested as medical record numbers.
- Unlabelled names that are in neither list, written alone on a line.

## Not done: a head-to-head with iLovePDF

Comparing on the same files means uploading them to iLovePDF. That is easy to
do by hand with the fake fixtures in `tests/fixtures/`, but it was not done
here.

## Possible next step

Open-source PII models do not beat good rules by much on unseen documents (a
2026 benchmark put Piiranha at 0.54 average F1, GLiNER at 0.54 and Presidio at
0.48). A small on-device model, such as a 27 MB BERT-small PII model through
Transformers.js, could still help with unlabelled names and companies as an
optional extra layer.
