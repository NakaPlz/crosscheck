# SERVICE LEVEL AGREEMENT

This Service Level Agreement ("SLA") applies to the Helios Platform provided under the Master Services Agreement between Northwind Analytics, Inc. ("Customer") and Helios Cloud Systems, Ltd. ("Vendor").

---

## 1. Scope

1.1 This SLA covers production availability of the Helios Platform and the support response targets in Section 6. It does not cover features marked "beta" or "preview".

## 2. Availability Commitment

2.1 **Vendor commits to a monthly Availability Commitment of 99.9%**, measured as the percentage of total minutes in a calendar month during which the production environment is available, excluding Scheduled Maintenance.

2.2 Availability is measured at the platform entry endpoint using Vendor's monitoring, the results of which are made available to Customer on request.

## 3. Scheduled Maintenance

3.1 Vendor may perform Scheduled Maintenance during announced windows on weekends between 22:00 and 04:00 UTC, with at least seventy-two (72) hours' notice.

3.2 Scheduled Maintenance is excluded from the availability calculation, up to a maximum of eight (8) hours per month.

## 4. Unavailability

4.1 A minute is unavailable when requests to the production endpoint fail at a rate above fifty percent (50%) across a full minute, as measured by Vendor's monitors.

4.2 Unavailability caused by Customer's systems, third-party networks, force majeure, or Customer's use outside the documentation does not count against the commitment.

## 5. Service Credits

5.1 If monthly availability falls below the Availability Commitment, Customer is entitled to service credits upon request submitted within thirty (30) days of the end of the affected month.

5.2 **Service credits shall not exceed twenty-five percent (25%) of the monthly fee for the affected month**, and are calculated as follows:
- Availability below 99.9% but at or above 99.0%: 10% of the monthly fee
- Availability below 99.0% but at or above 98.0%: 15% of the monthly fee
- Availability below 98.0%: 25% of the monthly fee

5.3 Service credits are Customer's sole and exclusive remedy for availability shortfalls.

## 6. Support Response Targets

6.1 **Severity 1 incidents are acknowledged within one (1) hour**, 24x7, and Vendor will provide continuous effort until a workaround or resolution is available.

6.2 Severity 2 incidents are acknowledged within four (4) business hours.

6.3 Severity 3 requests are acknowledged within one (1) business day.

## 7. Severity Definitions

- Severity 1: production unavailable or materially impaired for all users; data loss or security incident suspected.
- Severity 2: major function impaired for many users with no workaround.
- Severity 3: minor impairment, configuration questions, documentation issues.

## 8. Exclusions

8.1 This SLA does not apply to free trials, evaluation accounts, or downtime during emergency security maintenance necessary to address an active vulnerability, provided Vendor notifies Customer as soon as practicable.
