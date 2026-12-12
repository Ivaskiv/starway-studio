import { afterEach, describe, expect, it, vi } from 'vitest'
import { FEATURE_FLAG_REGISTRY, resolveFeatureGate } from '@/core/governance/featureFlags.js'

describe('monthly AI release registration safety', () => {
  afterEach(() => vi.unstubAllEnvs())

  it('keeps the registered monthly AI flag blocked without approval even when enabled by environment', () => {
    vi.stubEnv('FEATURE_MONTH_PLAN_AI_EXTERNAL_PROCESSING', 'true')
    expect(resolveFeatureGate({ flagName: 'month_plan_ai_external_processing' })).toMatchObject({
      enabled: false, reason: 'release_approval_pending', flag_name: 'month_plan_ai_external_processing',
    })
  })

  it('requires an evidence reference as well as a verified release decision', () => {
    const entry = FEATURE_FLAG_REGISTRY.month_plan_ai_external_processing
    try {
      vi.stubEnv('FEATURE_MONTH_PLAN_AI_EXTERNAL_PROCESSING', 'true')
      FEATURE_FLAG_REGISTRY.month_plan_ai_external_processing = { ...entry, releaseApproval: { status: 'verified', evidenceRef: '' } }
      expect(resolveFeatureGate({ flagName: 'month_plan_ai_external_processing' })).toMatchObject({ enabled: false, reason: 'release_approval_pending' })
      FEATURE_FLAG_REGISTRY.month_plan_ai_external_processing = { ...entry, releaseApproval: { status: 'verified', evidenceRef: 'synthetic-review-record' } }
      expect(resolveFeatureGate({ flagName: 'month_plan_ai_external_processing' })).toMatchObject({ enabled: true, reason: 'env_enabled' })
      vi.stubEnv('FEATURE_MONTH_PLAN_AI_EXTERNAL_PROCESSING', 'false')
      expect(resolveFeatureGate({ flagName: 'month_plan_ai_external_processing' })).toMatchObject({ enabled: false, reason: 'env_disabled' })
    } finally {
      FEATURE_FLAG_REGISTRY.month_plan_ai_external_processing = entry
    }
  })

  it('documents that default-disabled registration alone cannot represent pending legal approval', () => {
    // Characterize the existing contract using an existing flag, restoring it
    // immediately. No production registry entry or environment is changed.
    const original = FEATURE_FLAG_REGISTRY.product_intelligence
    try {
      FEATURE_FLAG_REGISTRY.product_intelligence = { ...original, defaultEnabled: false, rolloutPercent: 0 }
      vi.stubEnv('FEATURE_PRODUCT_INTELLIGENCE', 'true')
      expect(resolveFeatureGate({ flagName: 'product_intelligence' })).toMatchObject({
        enabled: true, reason: 'env_enabled',
      })
    } finally {
      FEATURE_FLAG_REGISTRY.product_intelligence = original
    }
  })
})
