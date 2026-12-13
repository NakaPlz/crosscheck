# HELIOS CLOUD SYSTEMS - SECURITY OVERVIEW

**Version 4.2 - Published October 2026**

This overview describes the security program of Helios Cloud Systems, Ltd. ("Helios") for the Helios Platform. It is provided to customers for information and forms Exhibit B to the Master Services Agreement.

---

## 1. Certifications and Governance

Helios maintains SOC 2 Type II and ISO/IEC 27001 certifications, renewed annually. A dedicated security team reports to the Chief Information Security Officer, who reviews the risk register quarterly. The Board receives a security report twice per year.

## 2. Access Control

Production access requires multi-factor authentication, is granted on least-privilege basis, and is reviewed quarterly. Administrative access is logged and reviewed weekly. Personnel receive background checks where permitted by law and complete security training at onboarding and annually thereafter.

## 3. Encryption

Customer data is encrypted in transit with TLS 1.2 or higher and at rest with AES-256. Keys are managed in a dedicated key management service with rotation at least annually. Customer-specific keys are available on request for enterprise plans.

## 4. Incident Response

4.1 Helios maintains a documented incident response plan, tested at least annually through tabletop exercises.

4.2 Suspected security incidents are triaged by the security team within one hour of detection.

4.3 **Security incidents affecting customer data are reported to affected customers within five (5) business days** of confirmation, together with a description of the incident and remediation steps.

4.4 Post-incident reviews are completed within thirty (30) days and shared with affected customers on request.

## 5. Subprocessors

5.1 Helios uses a limited set of subprocessors for hosting, support and monitoring, listed on its trust page.

5.2 **Customers are notified of new subprocessors ten (10) days before onboarding**, via the trust page and email to the registered security contact.

5.3 Helios conducts annual due diligence on subprocessors handling customer data.

## 6. Data Retention and Deletion

6.1 Customer data is retained during the subscription term and deleted after termination according to the Data Processing Addendum.

6.2 **Customer data, including backups and associated logs, is retained for twelve (12) months following contract termination** before final deletion from archival systems, unless a legal hold applies.

6.3 **Upon request, Helios provides written certification of deletion within thirty (30) days.** Log data is retained for 18 months for security monitoring purposes.

## 7. Audits and Assessments

7.1 **Customers may conduct audits at any time upon request**, subject to reasonable scheduling and confidentiality obligations.

7.2 Helios publishes its SOC 2 report under NDA through its trust portal.

7.3 Penetration tests are performed annually by an independent third party; summaries are available to customers.

## 8. Insurance and Business Continuity

8.1 **Helios maintains cyber liability coverage of US$1,000,000** and general liability coverage appropriate to its business.

8.2 A business continuity plan is tested annually. Recovery objectives: RTO 4 hours, RPO 1 hour for production data.

## 9. Vulnerability Management

Dependencies are scanned continuously. Critical vulnerabilities are remediated within 7 days, high within 30 days, medium within 90 days. A bug bounty program is operated continuously.

## 10. Contact

Security questions: security@helioscloud.example
