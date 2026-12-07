import { db } from './db.ts';

export const DEFAULT_TENANT_ID = 1;

export interface TenantContext {
  id: number;
  slug: string;
  name: string;
  plan_tier: 'free' | 'pro' | 'enterprise';
  status: 'active' | 'suspended';
  max_destinations: number;
  max_templates: number;
  max_monthly_posts: number;
  features: Record<string, boolean>;
}

export function getTenantContext(tenantId = DEFAULT_TENANT_ID): TenantContext {
  const row = db
    .prepare('SELECT * FROM tenants WHERE id = ?')
    .get(tenantId) as Record<string, unknown> | undefined;

  if (!row) {
    return {
      id: DEFAULT_TENANT_ID,
      slug: 'default',
      name: 'Default Independent Installation',
      plan_tier: 'free',
      status: 'active',
      max_destinations: 100,
      max_templates: 250,
      max_monthly_posts: 100000,
      features: {
        auto_posting: true,
        mini_app: true,
        monetag: true,
        referrals: true,
        backups: true,
      },
    };
  }

  let parsedFeatures: Record<string, boolean> = {};
  try {
    parsedFeatures = JSON.parse(String(row.features_json || '{}')) as Record<string, boolean>;
  } catch {
    parsedFeatures = {};
  }

  return {
    id: Number(row.id),
    slug: String(row.slug),
    name: String(row.name),
    plan_tier: (row.plan_tier as TenantContext['plan_tier']) || 'free',
    status: (row.status as TenantContext['status']) || 'active',
    max_destinations: Number(row.max_destinations || 100),
    max_templates: Number(row.max_templates || 250),
    max_monthly_posts: Number(row.max_monthly_posts || 100000),
    features: parsedFeatures,
  };
}

export function checkTenantQuota(
  tenantId: number,
  resource: 'destinations' | 'templates'
): { allowed: boolean; current: number; limit: number } {
  const tenant = getTenantContext(tenantId);
  if (tenant.status !== 'active') {
    return { allowed: false, current: 0, limit: 0 };
  }
  if (resource === 'destinations') {
    const count = (
      db.prepare('SELECT COUNT(*) as c FROM destinations WHERE tenant_id = ?').get(tenantId) as { c: number }
    ).c;
    return { allowed: count < tenant.max_destinations, current: count, limit: tenant.max_destinations };
  }
  const count = (
    db.prepare('SELECT COUNT(*) as c FROM templates WHERE tenant_id = ?').get(tenantId) as { c: number }
  ).c;
  return { allowed: count < tenant.max_templates, current: count, limit: tenant.max_templates };
}
