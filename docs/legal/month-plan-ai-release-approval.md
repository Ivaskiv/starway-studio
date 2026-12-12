# STARWAY monthly AI release approval record

Status: UNVERIFIED — release blocked. This record is not approval, consent,
a published privacy policy, or authorization to transmit data.

Scope: WEB-КАРТА → МІСЯЦІ → optional OpenAI draft. Canonical monthly AI
privacy source for review and eventual inclusion in the existing `/privacy`
page: [starway_monthly_ai_privacy_uk.md](../../public/deliverables/starway_monthly_ai_privacy_uk.md).
The broader [legal review draft](privacy-policy-draft-uk.md) remains
`NEEDS_LEGAL_APPROVAL`. Neither document is release approval or a published policy.

## Proposed opt-in processing contract — pending approval

- Purpose: create an editable draft for the selected month and year at the user's request.
- Proposed lawful basis: GDPR Article 6(1)(a), consent; legal applicability and the final consent wording are UNVERIFIED.
- Recipient: OpenAI API, chat completions. Data: the selected goal's text, its strategic actions and progress, and the relevant previous month's focus, actions and results if associated with that goal. The selected month and year are also sent.
- Internal user, goal, map and Telegram IDs, contact and payment fields, full Vision answers and unrelated goals are not sent as separate fields. User-entered free text can itself contain personal or sensitive data.
- Explicit, initially unchecked consent is required for each generation attempt. Refusal leaves manual planning available. The draft is not persisted until the user selects `ЗБЕРЕГТИ ПЛАН`.
- The user's consent and a separately verified release decision are both required; neither replaces the other.

| Required decision | Status | Evidence required |
| --- | --- | --- |
| Controller identity and jurisdiction | UNVERIFIED | Confirm the proposed controller Надія Дудикевич, actual role, jurisdiction and required details. |
| GDPR Article 6 legal basis | UNVERIFIED | Document the basis for this specific processing purpose and the approved consent contract. |
| OpenAI DPA and contracting party | UNVERIFIED | Evidence of applicable DPA acceptance and the actual contracting party for STARWAY's account. |
| Retention conditions | UNVERIFIED | Actual endpoint and project/organization data controls; no assumption of ZDR or MAM. |
| International transfer conditions | UNVERIFIED | Applicable transfer safeguards and any required assessment. |
| STARWAY plan and log retention | UNVERIFIED | Approved retention periods and deletion procedures for monthly plans and technical logs. |
| Public privacy policy version and effective date | UNVERIFIED | Approved policy text, version, effective date and publication evidence for `/privacy`. The current route contains a short static description and a pending-review notice, not the canonical draft. |

## Technical release boundary

The canonical owner is `backend/src/core/governance/featureFlags.ts`.
The service checks the registered `month_plan_ai_external_processing` flag.
It defaults to disabled and has `releaseApproval.status: pending` with no
evidence reference. The canonical resolver rejects it before any provider
request, even when `FEATURE_MONTH_PLAN_AI_EXTERNAL_PROCESSING=true`.

The existing registry now checks a source-controlled release decision before
the environment override for this flag. After the product/legal owners verify
the evidence, a reviewed code change must set the decision to `verified` and
record a nonempty reference to that evidence. This is a human-reviewed
attestation, not automated proof of legal validity or document authenticity.
Until then, changing an environment value cannot authorize processing. After
approval is recorded, the existing flag mechanism still controls rollout and
can disable the feature. Other flags keep their existing behavior.

## Release sequence

1. Resolve the UNVERIFIED legal and account items through the responsible
   product/legal owners. Integrate the approved policy text into the existing
   `/privacy` page, replacing its pending-review notice; do not publish the
   draft's owner-only checklist. Attach evidence for every item, including
   publication. A checkbox or environment value is not evidence of approval.
2. Have the responsible reviewer verify that evidence and record its reference
   and the verified decision in the canonical registry through code review.
3. Re-run synthetic service/controller/HTTP and manual-planning checks,
   typechecks and safe builds before separately enabling the flag.
4. After activation is authorized, verify one actual end-to-end generation,
   editable draft and explicit confirmation save. Record live evidence and
   check that disabling the canonical flag blocks further provider calls.

No approval, signature, effective date, publication or activation is recorded.
