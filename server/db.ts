import crypto from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { CryptoVault } from "./cryptoVault";
import { getDatabaseConfig } from "./dbConfig";
import { OutboxProcessor } from "./core/outboxWorker";
import { PaymentStateMachine, ensurePaymentSchema } from "./core/paymentService";
import { ensureShippingSchema } from "./services/shippingDomainService";
import { settleWalletReservationInTransaction, settleCouponReservationInTransaction } from "./services/customerCommerceService";
import {
  AccessActionType,
  AccessLevel,
  actionsForLevel,
  inferLevelFromActions,
  normalizeAccessActions,
  normalizeAccessLevel,
} from "./security/permissionsCatalog";
import {
  DEFAULT_SUPPORT_AI_CONFIG,
  DEFAULT_SUPPORT_KNOWLEDGE_ENTRIES,
  INITIAL_LEGAL_DOCUMENTS,
  LegalDocumentSection,
  SupportAiConfig,
  SupportKnowledgeEntry,
} from "./services/legalSeedData";
import {
  INITIAL_PRODUCTS,
  INITIAL_RULES,
  INITIAL_AUTOMATION_MATRIX,
  INITIAL_APPROVALS,
  INITIAL_DECISION_LOGS,
  INITIAL_CALENDAR_EVENTS,
  INITIAL_FINANCIAL_SUMMARY,
  INITIAL_MANUAL_TASKS
} from "../src/mockData";
import { INITIAL_SUPPLIERS } from "./data/procurementSuppliers";
import {
  INITIAL_SITE_CONFIG,
  INITIAL_BLOG_POSTS,
  INITIAL_STATIC_PAGES,
  INITIAL_CATEGORIES,
  mergeSiteConfig,
  SiteConfig,
  BlogPost,
  StaticPage,
  CategoryDetail
} from "../src/utils/cmsStore";
import {
  CanonicalProduct,
  Supplier,
  BusinessRule,
  AutomationMatrix,
  ApprovalItem,
  DecisionLog,
  CalendarEvent,
  StoreFinancialSummary,
  ManualTask
} from "../src/types";

// Initialize Database using configuration and safety guard
const dbConfig = getDatabaseConfig();
const db = new DatabaseSync(dbConfig.dbPath);

// Enable WAL for performance, concurrent reads, and durability
db.exec("PRAGMA journal_mode = WAL;");
db.exec("PRAGMA busy_timeout = 5000;");
db.exec("PRAGMA foreign_keys = ON;");

// Initialize Database Schema with Portable SQL Patterns
function initSchema() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS kv_store (
      key TEXT PRIMARY KEY,
      value TEXT
    );

    CREATE TABLE IF NOT EXISTS products (
      id TEXT PRIMARY KEY,
      sku TEXT,
      title TEXT,
      category TEXT,
      brand TEXT,
      retailPrice INTEGER,
      stock INTEGER,
      data TEXT
    );

    CREATE TABLE IF NOT EXISTS suppliers (
      id TEXT PRIMARY KEY,
      name TEXT,
      code TEXT,
      data TEXT
    );

    CREATE TABLE IF NOT EXISTS rules (
      id TEXT PRIMARY KEY,
      name TEXT,
      category TEXT,
      isEnabled INTEGER,
      data TEXT
    );

    CREATE TABLE IF NOT EXISTS approvals (
      id TEXT PRIMARY KEY,
      status TEXT,
      priority TEXT,
      createdAt TEXT,
      data TEXT
    );

    CREATE TABLE IF NOT EXISTS decision_logs (
      id TEXT PRIMARY KEY,
      timestamp TEXT,
      eventTrigger TEXT,
      data TEXT
    );

    CREATE TABLE IF NOT EXISTS calendar_events (
      id TEXT PRIMARY KEY,
      date TEXT,
      data TEXT
    );

    CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY,
      orderNumber TEXT UNIQUE,
      customerName TEXT,
      phone TEXT,
      phone_blind_index TEXT,
      totalAmount INTEGER,
      status TEXT,
      riskScore INTEGER,
      createdAt TEXT,
      created_at_iso TEXT,
      stock_released INTEGER NOT NULL DEFAULT 0,
      financial_settled INTEGER NOT NULL DEFAULT 0,
      data TEXT
    );

    CREATE TABLE IF NOT EXISTS customer_memory (
      id TEXT PRIMARY KEY,
      customer_id TEXT,
      blind_hash TEXT,
      data TEXT,
      updated_at TEXT
    );

    CREATE TABLE IF NOT EXISTS blog_posts (
      id TEXT PRIMARY KEY,
      slug TEXT,
      title TEXT,
      data TEXT
    );

    CREATE TABLE IF NOT EXISTS static_pages (
      id TEXT PRIMARY KEY,
      slug TEXT,
      title TEXT,
      data TEXT
    );

    CREATE TABLE IF NOT EXISTS categories (
      id TEXT PRIMARY KEY,
      slug TEXT,
      name TEXT,
      data TEXT
    );

    CREATE TABLE IF NOT EXISTS integrations (
      id TEXT PRIMARY KEY,
      provider TEXT,
      config TEXT,
      updatedAt TEXT
    );

    CREATE TABLE IF NOT EXISTS webhooks (
      id TEXT PRIMARY KEY,
      name TEXT,
      url TEXT,
      enabled INTEGER,
      createdAt TEXT
    );

    CREATE TABLE IF NOT EXISTS manual_tasks (
      id TEXT PRIMARY KEY,
      category TEXT,
      priority TEXT,
      status TEXT,
      createdAt TEXT,
      data TEXT
    );

    /* Phase 5: Transactional Outbox for Durable Background Jobs */
    CREATE TABLE IF NOT EXISTS outbox_events (
      id TEXT PRIMARY KEY,
      topic TEXT NOT NULL,
      schema_version INTEGER NOT NULL DEFAULT 1,
      payload TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'PENDING',
      attempt_count INTEGER NOT NULL DEFAULT 0,
      max_attempts INTEGER NOT NULL DEFAULT 5,
      next_retry_at TEXT NOT NULL,
      last_error TEXT,
      locked_at TEXT,
      locked_until TEXT,
      lease_token TEXT,
      created_at TEXT NOT NULL,
      delivered_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_outbox_queue ON outbox_events(status, next_retry_at);

    /* Phase 4: Idempotent Payment Transactions */
    CREATE TABLE IF NOT EXISTS payment_transactions (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL,
      idempotency_key TEXT UNIQUE,
      provider TEXT NOT NULL,
      amount INTEGER NOT NULL,
      currency TEXT NOT NULL DEFAULT 'IRT',
      status TEXT NOT NULL,
      provider_ref TEXT,
      error_message TEXT,
      expires_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_payment_tx_order ON payment_transactions(order_id, status, updated_at);
    CREATE INDEX IF NOT EXISTS idx_payment_tx_ref ON payment_transactions(provider_ref);

    /* Stock restock anomaly log (never fail silently on corrupted order JSON) */
    CREATE TABLE IF NOT EXISTS stock_recovery_errors (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL,
      reason TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    /* Customer Accounts (Phone-Keyed Username & Profile, Zero-Plaintext Encrypted at Rest) */
    CREATE TABLE IF NOT EXISTS customer_accounts (
      phone_blind_index TEXT PRIMARY KEY,
      phone_encrypted TEXT NOT NULL,
      preferred_name_encrypted TEXT NOT NULL DEFAULT '',
      full_name_encrypted TEXT NOT NULL DEFAULT '',
      email_encrypted TEXT NOT NULL DEFAULT '',
      national_id_encrypted TEXT NOT NULL DEFAULT '',
      addresses_encrypted TEXT NOT NULL DEFAULT '',
      account_type TEXT NOT NULL DEFAULT 'GUEST_1Y',
      is_verified INTEGER NOT NULL DEFAULT 0,
      verified_at TEXT,
      expires_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS customer_sessions (
      session_id_hash TEXT PRIMARY KEY,
      phone_blind_index TEXT NOT NULL,
      user_agent_hash TEXT NOT NULL DEFAULT '',
      ip_hash TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      last_seen_at TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      revoked_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_customer_sessions_phone ON customer_sessions(phone_blind_index, revoked_at, expires_at);

    /* SMS OTP Verification Challenges (Hashed OTP Only, Zero-Plaintext) */
    CREATE TABLE IF NOT EXISTS otp_verifications (
      phone_blind_index TEXT PRIMARY KEY,
      otp_hash TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      last_sent_at TEXT NOT NULL
    );

    /* Persistent Support Chat Sessions (Zero-Plaintext Encrypted at Rest) */
    CREATE TABLE IF NOT EXISTS support_sessions (
      id TEXT PRIMARY KEY,
      phone_blind_index TEXT NOT NULL,
      phone_encrypted TEXT NOT NULL,
      customer_name TEXT,
      title TEXT NOT NULL,
      active_flow TEXT,
      status TEXT NOT NULL DEFAULT 'ACTIVE',
      data_encrypted TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_support_sessions_phone ON support_sessions(phone_blind_index, updated_at);

    /* Scheduled Social Auto-Publishing Queue (Encrypted Payloads) */
    CREATE TABLE IF NOT EXISTS scheduled_social_posts (
      id TEXT PRIMARY KEY,
      channels_json TEXT NOT NULL,
      payload_encrypted TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'SCHEDULED',
      scheduled_at TEXT NOT NULL,
      published_at TEXT,
      results_json TEXT,
      last_error TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_scheduled_social_due ON scheduled_social_posts(status, scheduled_at);

    /* Enterprise Podcast & Media Management System */
    CREATE TABLE IF NOT EXISTS podcast_episodes (
      id TEXT PRIMARY KEY,
      article_id TEXT UNIQUE NOT NULL,
      article_slug TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'DRAFT',
      version INTEGER NOT NULL DEFAULT 1,
      content_fingerprint TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL,
      data_json TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_podcast_episodes_slug ON podcast_episodes(article_slug);

    CREATE TABLE IF NOT EXISTS podcast_jobs (
      id TEXT PRIMARY KEY,
      idempotency_key TEXT UNIQUE NOT NULL,
      episode_id TEXT NOT NULL,
      article_id TEXT NOT NULL,
      job_type TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'PENDING',
      priority INTEGER NOT NULL DEFAULT 5,
      stage TEXT NOT NULL DEFAULT 'queued',
      progress INTEGER NOT NULL DEFAULT 0,
      attempts INTEGER NOT NULL DEFAULT 0,
      max_attempts INTEGER NOT NULL DEFAULT 3,
      payload_json TEXT NOT NULL,
      last_error TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      completed_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_podcast_jobs_status ON podcast_jobs(status, created_at);

    CREATE TABLE IF NOT EXISTS podcast_usage_logs (
      id TEXT PRIMARY KEY,
      episode_id TEXT NOT NULL,
      article_id TEXT NOT NULL,
      provider TEXT NOT NULL,
      model TEXT NOT NULL,
      task TEXT NOT NULL,
      input_units INTEGER NOT NULL DEFAULT 0,
      output_units INTEGER NOT NULL DEFAULT 0,
      estimated_cost_usd REAL NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_podcast_usage_date ON podcast_usage_logs(created_at DESC);

    CREATE TABLE IF NOT EXISTS podcast_audit_logs (
      id TEXT PRIMARY KEY,
      episode_id TEXT,
      actor TEXT NOT NULL,
      action TEXT NOT NULL,
      details_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_podcast_audit_date ON podcast_audit_logs(created_at DESC);

    /* Multi-Role Editorial & Admin Staff Accounts (scrypt salted hashes only) */
    CREATE TABLE IF NOT EXISTS staff_users (
      id TEXT PRIMARY KEY,
      username TEXT UNIQUE NOT NULL,
      display_name TEXT NOT NULL,
      role TEXT NOT NULL,
      password_salt TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      last_login_at TEXT
    );

    /* Custom Dynamic RBAC Roles (created/managed by SUPER_ADMIN) */
    CREATE TABLE IF NOT EXISTS rbac_roles (
      id TEXT PRIMARY KEY,
      label TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      created_by TEXT NOT NULL DEFAULT 'admin',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    /* Granular Section-Level Permission Overrides (Role & Individual User, Level + Action Types + Expiry) */
    CREATE TABLE IF NOT EXISTS rbac_permission_overrides (
      id TEXT PRIMARY KEY,
      target_type TEXT NOT NULL,
      target_id TEXT NOT NULL,
      permission_key TEXT NOT NULL,
      access_level TEXT NOT NULL,
      actions_json TEXT NOT NULL,
      expires_at TEXT,
      updated_by TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(target_type, target_id, permission_key)
    );
    CREATE INDEX IF NOT EXISTS idx_rbac_overrides_target ON rbac_permission_overrides(target_type, target_id);
    CREATE INDEX IF NOT EXISTS idx_rbac_overrides_perm ON rbac_permission_overrides(permission_key);

    /* Hybrid Order Notifications (Automatic + Manual Fallback Ledger, Zero Plaintext Phone at Rest) */
    CREATE TABLE IF NOT EXISTS order_notifications (
      id TEXT PRIMARY KEY,
      dedupe_key TEXT UNIQUE NOT NULL,
      order_id TEXT NOT NULL,
      order_number TEXT NOT NULL,
      event_type TEXT NOT NULL,
      channel TEXT NOT NULL DEFAULT 'SMS',
      mode TEXT NOT NULL DEFAULT 'AUTOMATIC',
      recipient_phone_enc TEXT NOT NULL DEFAULT '',
      recipient_masked TEXT NOT NULL DEFAULT '',
      message_text TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'PENDING',
      provider TEXT,
      provider_message_id TEXT,
      error_message TEXT,
      attempt_count INTEGER NOT NULL DEFAULT 0,
      sent_by TEXT,
      manual_note TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      sent_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_order_notifications_order ON order_notifications(order_id, created_at DESC);

    /* Hybrid Multi-Stage Refund Requests (REQUESTED -> APPROVED -> EXECUTED -> VERIFIED | REJECTED) */
    CREATE TABLE IF NOT EXISTS refund_requests (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL,
      order_number TEXT NOT NULL,
      requested_amount INTEGER NOT NULL,
      reason TEXT NOT NULL,
      customer_note TEXT NOT NULL DEFAULT '',
      card_or_iban_masked TEXT NOT NULL DEFAULT '',
      requested_by_type TEXT NOT NULL DEFAULT 'CUSTOMER',
      requested_by_actor TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'REQUESTED',
      reviewed_by TEXT,
      reviewed_at TEXT,
      review_note TEXT,
      executed_by TEXT,
      executed_at TEXT,
      execution_mode TEXT,
      payment_reference TEXT,
      evidence TEXT,
      refund_tx_id TEXT,
      verified_by TEXT,
      verified_at TEXT,
      verification_note TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_refund_requests_order ON refund_requests(order_id, created_at DESC);

    /* Hybrid Critical Operations Audit Log */
    CREATE TABLE IF NOT EXISTS admin_operation_logs (
      id TEXT PRIMARY KEY,
      operation_type TEXT NOT NULL,
      mode TEXT NOT NULL DEFAULT 'MANUAL',
      target_type TEXT NOT NULL,
      target_id TEXT NOT NULL,
      actor TEXT NOT NULL,
      actor_role TEXT NOT NULL,
      reason TEXT NOT NULL DEFAULT '',
      details_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_admin_op_logs_date ON admin_operation_logs(created_at DESC);

    /* Persistent Supplier Availability & Cost Confirmations */
    CREATE TABLE IF NOT EXISTS supplier_confirmations (
      id TEXT PRIMARY KEY,
      order_id TEXT,
      order_number TEXT,
      product_id TEXT NOT NULL,
      offer_id TEXT,
      supplier_id TEXT,
      supplier_name TEXT,
      confirmed_price INTEGER NOT NULL DEFAULT 0,
      available_quantity INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL,
      source TEXT NOT NULL DEFAULT 'MANUAL',
      confirmation_method TEXT NOT NULL DEFAULT '',
      note TEXT NOT NULL DEFAULT '',
      verified_by TEXT NOT NULL,
      verified_by_role TEXT NOT NULL DEFAULT '',
      verified_at TEXT NOT NULL,
      expires_at TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_supplier_conf_order ON supplier_confirmations(order_id, verified_at DESC);
    CREATE INDEX IF NOT EXISTS idx_supplier_conf_prod ON supplier_confirmations(product_id, verified_at DESC);

    /* Private Customer Support Attachments (Stored outside public /uploads, owner/admin auth gated) */
    CREATE TABLE IF NOT EXISTS support_attachments (
      id TEXT PRIMARY KEY,
      session_id TEXT,
      ticket_id TEXT,
      owner_key TEXT NOT NULL DEFAULT '',
      owner_blind_index TEXT NOT NULL,
      filename_stored TEXT NOT NULL,
      original_name TEXT NOT NULL DEFAULT '',
      mime_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL DEFAULT 0,
      sha256 TEXT NOT NULL DEFAULT '',
      retained_until TEXT,
      deleted_at TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_support_attach_owner ON support_attachments(owner_blind_index, created_at DESC);

    /* Customer Problem & AI Error Reports (Idempotent, Non-Mutating Knowledge Governance) */
    CREATE TABLE IF NOT EXISTS support_reports (
      id TEXT PRIMARY KEY,
      idempotency_key TEXT UNIQUE NOT NULL,
      session_id TEXT NOT NULL,
      message_id TEXT,
      owner_blind_index TEXT NOT NULL,
      category TEXT NOT NULL,
      severity TEXT NOT NULL DEFAULT 'MEDIUM',
      note_encrypted TEXT NOT NULL DEFAULT '',
      context_snippet_encrypted TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'NEW',
      internal_notes_encrypted TEXT NOT NULL DEFAULT '',
      corrective_action TEXT NOT NULL DEFAULT '',
      reviewed_by TEXT,
      reviewed_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_support_reports_status ON support_reports(status, created_at DESC);

    /* Unified Customer Support Tickets & Live Escalations */
    CREATE TABLE IF NOT EXISTS support_tickets (
      id TEXT PRIMARY KEY,
      ticket_number TEXT UNIQUE NOT NULL,
      source TEXT NOT NULL DEFAULT 'CONTACT_FORM',
      session_id TEXT,
      owner_blind_index TEXT NOT NULL DEFAULT '',
      customer_phone_encrypted TEXT NOT NULL DEFAULT '',
      customer_contact_encrypted TEXT NOT NULL DEFAULT '',
      customer_name_encrypted TEXT NOT NULL DEFAULT '',
      subject TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'general',
      priority TEXT NOT NULL DEFAULT 'NORMAL',
      status TEXT NOT NULL DEFAULT 'NEW',
      assigned_to TEXT,
      context_packet_encrypted TEXT NOT NULL DEFAULT '',
      internal_notes_encrypted TEXT NOT NULL DEFAULT '',
      owner_decision_status TEXT NOT NULL DEFAULT 'NONE',
      owner_decision_by TEXT,
      owner_decision_at TEXT,
      owner_decision_note TEXT,
      first_response_at TEXT,
      resolved_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_support_tickets_status ON support_tickets(status, updated_at DESC);
    CREATE INDEX IF NOT EXISTS idx_support_tickets_owner ON support_tickets(owner_blind_index, updated_at DESC);

    /* Messages inside Unified Support Tickets */
    CREATE TABLE IF NOT EXISTS support_ticket_messages (
      id TEXT PRIMARY KEY,
      ticket_id TEXT NOT NULL,
      sender_type TEXT NOT NULL,
      sender_actor TEXT NOT NULL DEFAULT '',
      text_encrypted TEXT NOT NULL DEFAULT '',
      attachment_ids_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_support_tkt_msg_ticket ON support_ticket_messages(ticket_id, created_at ASC);

    /* Unlisted Product Sourcing Requests (Consent Required, Non-Binding) */
    CREATE TABLE IF NOT EXISTS support_sourcing_requests (
      id TEXT PRIMARY KEY,
      idempotency_key TEXT UNIQUE NOT NULL,
      session_id TEXT,
      owner_blind_index TEXT NOT NULL DEFAULT '',
      product_name TEXT NOT NULL,
      intended_use TEXT NOT NULL DEFAULT '',
      specs TEXT NOT NULL DEFAULT '',
      contact_encrypted TEXT NOT NULL DEFAULT '',
      consent_given INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'NEW',
      admin_note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_sourcing_req_status ON support_sourcing_requests(status, created_at DESC);

    /* Owner-Only Financial & Policy Exception Decisions (Audit-Logged) */
    CREATE TABLE IF NOT EXISTS support_owner_decisions (
      id TEXT PRIMARY KEY,
      ticket_id TEXT,
      session_id TEXT,
      owner_blind_index TEXT NOT NULL DEFAULT '',
      decision_type TEXT NOT NULL,
      summary TEXT NOT NULL,
      evidence_encrypted TEXT NOT NULL DEFAULT '',
      requested_amount INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'PENDING',
      decided_by TEXT,
      decided_by_role TEXT,
      decision_note TEXT NOT NULL DEFAULT '',
      customer_notified_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_owner_decisions_status ON support_owner_decisions(status, created_at DESC);

    /* Real Live Human Support Agent Presence (Heartbeat-Derived) */
    CREATE TABLE IF NOT EXISTS support_agent_presence (
      username TEXT PRIMARY KEY,
      display_name TEXT NOT NULL,
      role TEXT NOT NULL,
      is_online INTEGER NOT NULL DEFAULT 0,
      last_heartbeat_at TEXT NOT NULL,
      max_concurrent INTEGER NOT NULL DEFAULT 5,
      updated_at TEXT NOT NULL
    );

    /* Customer Consent Ledger (Registration, Marketing SMS/Email, Cookies, Sourcing) */
    CREATE TABLE IF NOT EXISTS customer_consents (
      id TEXT PRIMARY KEY,
      phone_blind_index TEXT NOT NULL DEFAULT '',
      visitor_id TEXT NOT NULL DEFAULT '',
      category TEXT NOT NULL,
      accepted INTEGER NOT NULL DEFAULT 0,
      document_slug TEXT NOT NULL DEFAULT '',
      document_version TEXT NOT NULL DEFAULT '1.0.0',
      channel TEXT NOT NULL DEFAULT 'WEB',
      ip_hash TEXT NOT NULL DEFAULT '',
      user_agent_short TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_customer_consents_phone ON customer_consents(phone_blind_index, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_customer_consents_visitor ON customer_consents(visitor_id, created_at DESC);

    /* Versioned Legal Documents (terms, privacy, cookies) */
    CREATE TABLE IF NOT EXISTS legal_documents (
      slug TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      summary TEXT NOT NULL DEFAULT '',
      version TEXT NOT NULL DEFAULT '1.0.0',
      published_at TEXT NOT NULL,
      sections_json TEXT NOT NULL,
      owner_review_flags_json TEXT NOT NULL DEFAULT '[]',
      change_note TEXT NOT NULL DEFAULT '',
      updated_by TEXT NOT NULL DEFAULT 'system',
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS legal_document_versions (
      id TEXT PRIMARY KEY,
      slug TEXT NOT NULL,
      version TEXT NOT NULL,
      title TEXT NOT NULL,
      summary TEXT NOT NULL DEFAULT '',
      sections_json TEXT NOT NULL,
      owner_review_flags_json TEXT NOT NULL DEFAULT '[]',
      change_note TEXT NOT NULL DEFAULT '',
      published_at TEXT NOT NULL,
      updated_by TEXT NOT NULL DEFAULT 'system'
    );
    CREATE INDEX IF NOT EXISTS idx_legal_doc_ver_slug ON legal_document_versions(slug, published_at DESC);

    CREATE TABLE IF NOT EXISTS watchlist_targets (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      site_url TEXT NOT NULL,
      source_type TEXT NOT NULL DEFAULT 'GENERAL_STORE',
      scope TEXT NOT NULL DEFAULT 'CATEGORIES',
      category_urls_json TEXT NOT NULL DEFAULT '[]',
      schedule_minutes INTEGER NOT NULL DEFAULT 360,
      enabled INTEGER NOT NULL DEFAULT 1,
      max_items_per_scan INTEGER NOT NULL DEFAULT 15,
      last_run_at TEXT,
      next_run_at TEXT,
      last_status TEXT NOT NULL DEFAULT 'IDLE',
      last_error TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS watchlist_findings (
      id TEXT PRIMARY KEY,
      target_id TEXT NOT NULL,
      target_name TEXT NOT NULL,
      source_url TEXT NOT NULL,
      source_title TEXT NOT NULL,
      source_category TEXT NOT NULL DEFAULT 'عمومی',
      source_price INTEGER NOT NULL DEFAULT 0,
      source_currency TEXT NOT NULL DEFAULT 'UNKNOWN',
      source_image TEXT NOT NULL DEFAULT '',
      source_rank INTEGER NOT NULL DEFAULT 1,
      source_sales_badge TEXT NOT NULL DEFAULT '',
      source_specs_json TEXT NOT NULL DEFAULT '[]',
      match_status TEXT NOT NULL DEFAULT 'NO_SUPPLIER',
      matched_suppliers_json TEXT NOT NULL DEFAULT '[]',
      supplier_count INTEGER NOT NULL DEFAULT 0,
      best_supplier_cost INTEGER NOT NULL DEFAULT 0,
      total_supplier_stock INTEGER NOT NULL DEFAULT 0,
      import_status TEXT NOT NULL DEFAULT 'PENDING',
      imported_product_id TEXT,
      rewritten_draft_json TEXT,
      discovered_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_watchlist_findings_target ON watchlist_findings(target_id, match_status, discovered_at DESC);
    CREATE INDEX IF NOT EXISTS idx_watchlist_findings_url ON watchlist_findings(source_url);

    CREATE TABLE IF NOT EXISTS watchlist_runs (
      id TEXT PRIMARY KEY,
      target_id TEXT NOT NULL,
      target_name TEXT NOT NULL,
      trigger_type TEXT NOT NULL DEFAULT 'MANUAL',
      status TEXT NOT NULL DEFAULT 'SUCCESS',
      scanned_urls_json TEXT NOT NULL DEFAULT '[]',
      found_count INTEGER NOT NULL DEFAULT 0,
      exact_match_count INTEGER NOT NULL DEFAULT 0,
      similar_match_count INTEGER NOT NULL DEFAULT 0,
      no_supplier_count INTEGER NOT NULL DEFAULT 0,
      error_message TEXT,
      started_at TEXT NOT NULL,
      finished_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_watchlist_runs_target ON watchlist_runs(target_id, started_at DESC);

    CREATE TABLE IF NOT EXISTS watchlist_finding_snapshots (
      id TEXT PRIMARY KEY,
      finding_id TEXT NOT NULL,
      product_key TEXT NOT NULL,
      target_id TEXT NOT NULL,
      target_name TEXT NOT NULL,
      source_title TEXT NOT NULL,
      source_category TEXT NOT NULL DEFAULT 'عمومی',
      source_url TEXT NOT NULL,
      source_price INTEGER NOT NULL DEFAULT 0,
      source_currency TEXT NOT NULL DEFAULT 'UNKNOWN',
      source_rank INTEGER NOT NULL DEFAULT 0,
      source_stock INTEGER,
      source_availability TEXT NOT NULL DEFAULT 'UNKNOWN',
      source_sales_badge TEXT NOT NULL DEFAULT '',
      captured_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_watchlist_snapshots_product_time
      ON watchlist_finding_snapshots(product_key, captured_at DESC);
    CREATE INDEX IF NOT EXISTS idx_watchlist_snapshots_target_time
      ON watchlist_finding_snapshots(target_id, captured_at DESC);

    CREATE TABLE IF NOT EXISTS product_stock_alerts (
      id TEXT PRIMARY KEY,
      product_id TEXT NOT NULL,
      product_title TEXT NOT NULL,
      contact TEXT NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'WAITING',
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_product_stock_alerts_pid ON product_stock_alerts(product_id, created_at DESC);
  `);

  // Additive migrations for market source and currency fields on existing watchlists.
  try {
    db.exec("ALTER TABLE watchlist_targets ADD COLUMN source_type TEXT NOT NULL DEFAULT 'GENERAL_STORE';");
  } catch {
    // Column already exists.
  }
  try {
    db.exec("ALTER TABLE watchlist_findings ADD COLUMN source_currency TEXT NOT NULL DEFAULT 'UNKNOWN';");
  } catch {
    // Column already exists.
  }

  // Migration guard for supplier_confirmations.verified_by_role
  try {
    db.exec("ALTER TABLE supplier_confirmations ADD COLUMN verified_by_role TEXT NOT NULL DEFAULT '';");
  } catch {
    // Column already exists
  }

  // Migration guards for orders idempotency_key
  try {
    db.exec("ALTER TABLE orders ADD COLUMN idempotency_key TEXT;");
  } catch {
    // Column already exists
  }
  try {
    db.exec("CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_idempotency ON orders(idempotency_key);");
  } catch {
    // Index already exists
  }

  // Migration guard: ensure lease_token column exists in existing outbox_events tables
  try {
    db.exec("ALTER TABLE outbox_events ADD COLUMN lease_token TEXT;");
  } catch {
    // Column already exists
  }

  // Migration guards for pre-existing customer_accounts tables
  const customerAlterStatements = [
    "ALTER TABLE customer_accounts ADD COLUMN email_encrypted TEXT NOT NULL DEFAULT '';",
    "ALTER TABLE customer_accounts ADD COLUMN national_id_encrypted TEXT NOT NULL DEFAULT '';",
    "ALTER TABLE customer_accounts ADD COLUMN addresses_encrypted TEXT NOT NULL DEFAULT '';",
    "ALTER TABLE customer_accounts ADD COLUMN account_type TEXT NOT NULL DEFAULT 'GUEST_1Y';",
    "ALTER TABLE customer_accounts ADD COLUMN is_verified INTEGER NOT NULL DEFAULT 0;",
    "ALTER TABLE customer_accounts ADD COLUMN verified_at TEXT;",
    "ALTER TABLE customer_accounts ADD COLUMN expires_at TEXT;"
  ];
  for (const sql of customerAlterStatements) {
    try {
      db.exec(sql);
    } catch {
      // Column already exists
    }
  }

  // Safe one-time migration: scrub legacy fabricated tracking values on un-dispatched orders
  try {
    const migrated = db.prepare("SELECT value FROM kv_store WHERE key = 'migrated_clean_tracking_v1'").get() as { value: string } | undefined;
    if (!migrated) {
      const orderRows = db.prepare("SELECT id, status, data FROM orders").all() as Array<{ id: string; status: string; data: string | null }>;
      const updStmt = db.prepare("UPDATE orders SET data = ? WHERE id = ?");
      for (const row of orderRows) {
        if (!row.data) continue;
        const parsed = CryptoVault.decryptJson<any>(row.data, null);
        if (!parsed || typeof parsed !== "object") continue;
        const trk = String(parsed.trackingCode || parsed.carrierTrackingCode || "").trim();
        const isDummy = trk === "TRK-PENDING" || (trk.startsWith("SHP-") && !parsed.fulfillment?.dispatchedAt);
        if (isDummy) {
          parsed.trackingCode = null;
          parsed.carrierTrackingCode = null;
          delete parsed.trackingNumber;
          updStmt.run(CryptoVault.encryptJson(parsed), row.id);
        }
      }
      db.prepare("INSERT OR REPLACE INTO kv_store (key, value) VALUES ('migrated_clean_tracking_v1', ?)").run(new Date().toISOString());
    }
  } catch {
    // Safe non-fatal migration guard
  }

  // Additive local shipment domain; orders remain the system of record if a carrier is unavailable.
  ensureShippingSchema(db);

  // Ensure Phase 4 payment & stock recovery schema migrations are present on existing DBs
  ensurePaymentSchema(db);
}

initSchema();

// Seed Database on startup if empty
function seedDatabaseIfNeeded() {
  // Repair legacy image URLs and migrate raster JPG/PNG product paths to optimized WebP in pre-existing rows
  try {
    const legacyImageFixes: Array<[string, string]> = [
      ['https://images.unsplash.com/photo-1544367567-0f2fcb009e0b?w=600&auto=format&fit=crop&q=80', '/assets/products/massage-gun.webp'],
      ['https://images.unsplash.com/photo-1512290900672-1f55b991b585?w=600&auto=format&fit=crop&q=80', '/assets/products/microderm.webp'],
      ['/assets/products/massage-gun.jpg', '/assets/products/massage-gun.webp'],
      ['/assets/products/microderm.jpg', '/assets/products/microderm.webp'],
      ['&auto=format&fit=crop&q=80', '&auto=format&fit=crop&q=75&fm=webp'],
      ['?auto=format&fit=crop&w=800&q=80', '?auto=format&fit=crop&w=800&q=75&fm=webp'],
    ];
    const updateProdData = db.prepare("UPDATE products SET data = ? WHERE id = ?");
    const rows = db.prepare("SELECT id, data FROM products").all() as { id: string; data: string }[];
    for (const row of rows) {
      let updated = row.data;
      for (const [oldUrl, newUrl] of legacyImageFixes) {
        if (updated.includes(oldUrl)) {
          updated = updated.split(oldUrl).join(newUrl);
        }
      }
      if (updated !== row.data) {
        updateProdData.run(updated, row.id);
      }
    }
  } catch (e) {
    console.warn("Product image migration skipped:", e);
  }

  // Idempotent migration: keep static_pages aligned with updated FAQ/Privacy/About/Contact defaults
  try {
    const upsertPage = db.prepare(`
      INSERT INTO static_pages (id, slug, title, data)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET title = excluded.title, data = excluded.data
    `);
    for (const p of INITIAL_STATIC_PAGES) {
      const existing = db.prepare("SELECT data FROM static_pages WHERE id = ?").get(p.id) as { data: string } | undefined;
      if (
        !existing ||
        existing.data.includes("نشانی دفتر") ||
        existing.data.includes("پروژکتور پرتابل به رایانه نیاز داره") ||
        (p.id === "page_about" && !existing.data.includes("شجاعت در گفتن حقیقت")) ||
        (p.id === "page_privacy" && !existing.data.includes("حداقل‌سازی داده")) ||
        (p.id === "page_faq" && !existing.data.includes("طبیعی است درباره شرایط تست"))
      ) {
        upsertPage.run(p.id, p.slug, p.title, JSON.stringify(p));
      }
    }
  } catch (e) {
    console.warn("Static pages migration skipped:", e);
  }

  // Idempotent seed for Legal Documents (terms, privacy, cookies) + Support AI Config & Knowledge Base + Legacy Tickets Migration
  try {
    const existingLegalCount = db.prepare("SELECT COUNT(*) as c FROM legal_documents").get() as { c: number };
    const existingLegalSlugs = new Set(
      (db.prepare("SELECT slug FROM legal_documents").all() as Array<{ slug: string }>).map((r) => r.slug)
    );
    const insLegal = db.prepare(`
      INSERT INTO legal_documents (
        slug, title, summary, version, published_at, sections_json, owner_review_flags_json, change_note, updated_by, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'system', ?)
      ON CONFLICT(slug) DO NOTHING
    `);
    const insLegalVer = db.prepare(`
      INSERT INTO legal_document_versions (
        id, slug, version, title, summary, sections_json, owner_review_flags_json, change_note, published_at, updated_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'system')
      ON CONFLICT(id) DO NOTHING
    `);
    for (const doc of INITIAL_LEGAL_DOCUMENTS) {
      if (!existingLegalSlugs.has(doc.slug) || existingLegalCount.c < INITIAL_LEGAL_DOCUMENTS.length) {
        const secJson = JSON.stringify(doc.sections);
        const flagsJson = JSON.stringify(doc.ownerReviewFlags || []);
        insLegal.run(
          doc.slug,
          doc.title,
          doc.summary,
          doc.version,
          doc.publishedAt,
          secJson,
          flagsJson,
          doc.changeNote,
          doc.publishedAt
        );
        insLegalVer.run(
          `ldv_${doc.slug}_${doc.version}`,
          doc.slug,
          doc.version,
          doc.title,
          doc.summary,
          secJson,
          flagsJson,
          doc.changeNote,
          doc.publishedAt
        );
      }
    }

    const aiCfgRow = db.prepare("SELECT value FROM kv_store WHERE key = 'support_ai_config_v1'").get();
    if (!aiCfgRow) {
      db.prepare("INSERT OR REPLACE INTO kv_store (key, value) VALUES ('support_ai_config_v1', ?)").run(
        JSON.stringify(DEFAULT_SUPPORT_AI_CONFIG)
      );
    }

    const kbRow = db.prepare("SELECT value FROM kv_store WHERE key = 'support_knowledge_base_v1'").get();
    if (!kbRow) {
      db.prepare("INSERT OR REPLACE INTO kv_store (key, value) VALUES ('support_knowledge_base_v1', ?)").run(
        JSON.stringify(DEFAULT_SUPPORT_KNOWLEDGE_ENTRIES)
      );
    }

    // One-time idempotent migration from legacy contact_tickets_v1 KV into unified support_tickets
    const legacyMigrated = db.prepare("SELECT value FROM kv_store WHERE key = 'migrated_contact_tickets_v2'").get();
    if (!legacyMigrated) {
      const legacyRow = db.prepare("SELECT value FROM kv_store WHERE key = 'contact_tickets_v1'").get() as { value: string } | undefined;
      if (legacyRow?.value) {
        const legacyList = JSON.parse(legacyRow.value);
        if (Array.isArray(legacyList)) {
          const legacyStatusMap: Record<string, string> = {
            OPEN: "NEW",
            IN_PROGRESS: "UNDER_REVIEW",
            RESOLVED: "ANSWERED",
          };
          for (const t of legacyList) {
            if (!t || !t.ticketNumber) continue;
            const tId = String(t.id || `tkt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`);
            const existsRow = db.prepare("SELECT id FROM support_tickets WHERE id = ? OR ticket_number = ? LIMIT 1").get(tId, String(t.ticketNumber));
            if (existsRow) continue;
            const contactStr = String(t.contact || "").trim();
            const createdAt = String(t.createdAt || new Date().toISOString());
            const updatedAt = String(t.repliedAt || createdAt);
            const mappedStatus = legacyStatusMap[String(t.status || "OPEN").toUpperCase()] || "NEW";
            db.prepare(`
              INSERT INTO support_tickets (
                id, ticket_number, source, session_id, owner_blind_index,
                customer_phone_encrypted, customer_contact_encrypted, customer_name_encrypted,
                subject, category, priority, status, assigned_to, context_packet_encrypted,
                internal_notes_encrypted, owner_decision_status, first_response_at, resolved_at, created_at, updated_at
              ) VALUES (?, ?, 'CONTACT_FORM', NULL, ?, '', ?, ?, ?, ?, 'NORMAL', ?, NULL, '', '', 'NONE', ?, ?, ?, ?)
            `).run(
              tId,
              String(t.ticketNumber).toUpperCase(),
              contactStr ? CryptoVault.blindIndex(contactStr) : "",
              contactStr ? CryptoVault.encryptString(contactStr) : "",
              t.name ? CryptoVault.encryptString(String(t.name)) : "",
              String(t.subject || "پیام پشتیبانی"),
              String(t.department || "general"),
              mappedStatus,
              t.repliedAt ? String(t.repliedAt) : null,
              mappedStatus === "ANSWERED" ? updatedAt : null,
              createdAt,
              updatedAt
            );
            if (t.message) {
              db.prepare(`
                INSERT INTO support_ticket_messages (id, ticket_id, sender_type, sender_actor, text_encrypted, attachment_ids_json, created_at)
                VALUES (?, ?, 'CUSTOMER', ?, ?, '[]', ?)
              `).run(`tmsg_${tId}_1`, tId, String(t.name || "مشتری"), CryptoVault.encryptString(String(t.message)), createdAt);
            }
            if (t.adminReply) {
              db.prepare(`
                INSERT INTO support_ticket_messages (id, ticket_id, sender_type, sender_actor, text_encrypted, attachment_ids_json, created_at)
                VALUES (?, ?, 'ADMIN', 'admin', ?, '[]', ?)
              `).run(`tmsg_${tId}_2`, tId, CryptoVault.encryptString(String(t.adminReply)), updatedAt);
            }
          }
        }
      }
      db.prepare("INSERT OR REPLACE INTO kv_store (key, value) VALUES ('migrated_contact_tickets_v2', ?)").run(new Date().toISOString());
    }
  } catch (e) {
    console.warn("Support & legal database seed skipped:", e);
  }

  const prodCheck = db.prepare("SELECT COUNT(*) as count FROM products").get() as { count: number };
  if (prodCheck && prodCheck.count > 0) {
    return;
  }

  console.log("Seeding initial store data into SQLite database...");

  // Products
  const insertProd = db.prepare(`
    INSERT INTO products (id, sku, title, category, brand, retailPrice, stock, data)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      sku = excluded.sku,
      title = excluded.title,
      retailPrice = excluded.retailPrice,
      stock = excluded.stock,
      data = excluded.data
  `);
  for (const p of INITIAL_PRODUCTS) {
    const totalStock = p.supplierOffers?.reduce((s, o) => s + (o.stock || 0), 0) || 0;
    insertProd.run(
      p.id,
      p.sku,
      p.title,
      p.category,
      p.brand || p.brandFa || "",
      p.retailPrice,
      totalStock,
      JSON.stringify(p)
    );
  }

  // Suppliers
  const insertSup = db.prepare(`
    INSERT INTO suppliers (id, name, code, data)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET name = excluded.name, data = excluded.data
  `);
  for (const s of INITIAL_SUPPLIERS) {
    insertSup.run(s.id, s.name, s.code, JSON.stringify(s));
  }

  // Rules
  const insertRule = db.prepare(`
    INSERT INTO rules (id, name, category, isEnabled, data)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET name = excluded.name, data = excluded.data
  `);
  for (const r of INITIAL_RULES) {
    insertRule.run(r.id, r.name, r.category, r.isEnabled ? 1 : 0, JSON.stringify(r));
  }

  // KV Items
  const setKV = (k: string, v: any) => {
    db.prepare(`
      INSERT INTO kv_store (key, value)
      VALUES (?, ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value
    `).run(k, JSON.stringify(v));
  };
  setKV("automation_matrix", INITIAL_AUTOMATION_MATRIX);
  setKV("financial_summary", INITIAL_FINANCIAL_SUMMARY);
  setKV("site_config", INITIAL_SITE_CONFIG);

  // Approvals
  const insertAppr = db.prepare(`
    INSERT INTO approvals (id, status, priority, createdAt, data)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET status = excluded.status, data = excluded.data
  `);
  for (const a of INITIAL_APPROVALS) {
    insertAppr.run(a.id, a.status, a.priority, a.createdAt, JSON.stringify(a));
  }

  // Decision Logs
  const insertLog = db.prepare(`
    INSERT INTO decision_logs (id, timestamp, eventTrigger, data)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET data = excluded.data
  `);
  for (const log of INITIAL_DECISION_LOGS) {
    insertLog.run(log.id, log.timestamp, log.eventTrigger, JSON.stringify(log));
  }

  // Calendar Events
  const insertEvent = db.prepare(`
    INSERT INTO calendar_events (id, date, data)
    VALUES (?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET data = excluded.data
  `);
  for (const ev of INITIAL_CALENDAR_EVENTS) {
    insertEvent.run(ev.id, ev.dateStr || "", JSON.stringify(ev));
  }

  // Blog Posts
  const insertBlog = db.prepare(`
    INSERT INTO blog_posts (id, slug, title, data)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET title = excluded.title, data = excluded.data
  `);
  for (const b of INITIAL_BLOG_POSTS) {
    insertBlog.run(b.id, b.slug, b.title, JSON.stringify(b));
  }

  // Static Pages
  const insertPage = db.prepare(`
    INSERT INTO static_pages (id, slug, title, data)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET title = excluded.title, data = excluded.data
  `);
  for (const p of INITIAL_STATIC_PAGES) {
    insertPage.run(p.id, p.slug, p.title, JSON.stringify(p));
  }

  // Categories
  const insertCategory = db.prepare(`
    INSERT INTO categories (id, slug, name, data)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET name = excluded.name, data = excluded.data
  `);
  for (const c of INITIAL_CATEGORIES) {
    insertCategory.run(c.id, c.slug, c.name, JSON.stringify(c));
  }

  // Manual Tasks
  const insertTask = db.prepare(`
    INSERT INTO manual_tasks (id, category, priority, status, createdAt, data)
    VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO NOTHING
  `);
  for (const t of INITIAL_MANUAL_TASKS) {
    insertTask.run(t.id, t.category, t.priority, t.status, t.createdAt, JSON.stringify(t));
  }

  console.log("SQLite database seeded successfully.");
}

seedDatabaseIfNeeded();

export class InsufficientStockError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InsufficientStockError";
  }
}

// Database Access Object (Clean Engine)
export const CommerceDB = {
  getRawDb(): DatabaseSync {
    return db;
  },

  getBootstrap() {
    const prodRows = db.prepare("SELECT data FROM products").all() as { data: string }[];
    const products: CanonicalProduct[] = prodRows.map(r => JSON.parse(r.data));

    const supRows = db.prepare("SELECT data FROM suppliers").all() as { data: string }[];
    const suppliers: Supplier[] = supRows.map(r => JSON.parse(r.data));

    const ruleRows = db.prepare("SELECT data FROM rules").all() as { data: string }[];
    const rules: BusinessRule[] = ruleRows.map(r => JSON.parse(r.data));

    const getKV = (k: string) => {
      const row = db.prepare("SELECT value FROM kv_store WHERE key = ?").get(k) as { value: string } | undefined;
      return row ? JSON.parse(row.value) : null;
    };

    const automationMatrix: AutomationMatrix = getKV("automation_matrix") || INITIAL_AUTOMATION_MATRIX;
    const rawSummary = getKV("financial_summary") || {};
    const summary: StoreFinancialSummary = {
      ...INITIAL_FINANCIAL_SUMMARY,
      grossSales: 0,
      collectedPayments: 0,
      refunds: 0,
      netRevenue: 0,
      supplierCost: 0,
      shippingCost: 0,
      paymentFee: 0,
      contributionProfit: 0,
      pendingOrdersCount: 0,
      paidOrdersCount: 0,
      refundedOrdersCount: 0,
      ...rawSummary,
    };
    const siteConfig: SiteConfig = mergeSiteConfig(getKV("site_config") || INITIAL_SITE_CONFIG);

    const apprRows = db.prepare("SELECT data FROM approvals ORDER BY createdAt DESC").all() as { data: string }[];
    const approvals: ApprovalItem[] = apprRows.map(r => JSON.parse(r.data));

    const logRows = db.prepare("SELECT data FROM decision_logs ORDER BY timestamp DESC LIMIT 50").all() as { data: string }[];
    const decisionLogs: DecisionLog[] = logRows.map(r => JSON.parse(r.data));

    const evRows = db.prepare("SELECT data FROM calendar_events").all() as { data: string }[];
    const events: CalendarEvent[] = evRows.map(r => JSON.parse(r.data));

    const blogRows = db.prepare("SELECT data FROM blog_posts").all() as { data: string }[];
    const blogPosts: BlogPost[] = blogRows.map(r => JSON.parse(r.data));

    const pageRows = db.prepare("SELECT data FROM static_pages").all() as { data: string }[];
    const staticPages: StaticPage[] = pageRows.map(r => JSON.parse(r.data));

    const catRows = db.prepare("SELECT data FROM categories").all() as { data: string }[];
    const categories: CategoryDetail[] = catRows.map(r => JSON.parse(r.data));

    const orderRows = db.prepare("SELECT data FROM orders ORDER BY createdAt DESC LIMIT 100").all() as { data: string }[];
    const orders = orderRows
      .map(r => {
        try {
          return CryptoVault.decryptJson(r.data);
        } catch {
          return null;
        }
      })
      .filter(Boolean);

    const integRows = db.prepare("SELECT id, provider, config, updatedAt FROM integrations").all() as any[];
    const integrations = integRows.map(r => ({
      id: r.id,
      provider: r.provider,
      config: CryptoVault.decryptJson(r.config, {}),
      updatedAt: r.updatedAt
    }));

    const webhookRows = db.prepare("SELECT id, name, url, enabled, createdAt FROM webhooks").all() as any[];

    let manualTasks: ManualTask[] = [];
    try {
      const taskRows = db.prepare("SELECT data FROM manual_tasks ORDER BY createdAt DESC").all() as { data: string }[];
      manualTasks = taskRows.map(r => JSON.parse(r.data));
    } catch {
      manualTasks = INITIAL_MANUAL_TASKS;
    }

    return {
      products,
      suppliers,
      rules,
      automationMatrix,
      approvals,
      decisionLogs,
      events,
      summary,
      financialSummary: summary,
      siteConfig,
      blogPosts,
      staticPages,
      categories,
      orders,
      integrations,
      webhooks: webhookRows,
      manualTasks
    };
  },

  // Manual Tasks
  getManualTasks(): ManualTask[] {
    try {
      const rows = db.prepare("SELECT data FROM manual_tasks ORDER BY createdAt DESC").all() as { data: string }[];
      return rows.map(r => JSON.parse(r.data));
    } catch {
      return INITIAL_MANUAL_TASKS;
    }
  },

  saveManualTask(task: ManualTask) {
    const stmt = db.prepare(`
      INSERT INTO manual_tasks (id, category, priority, status, createdAt, data)
      VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        category = excluded.category,
        priority = excluded.priority,
        status = excluded.status,
        data = excluded.data
    `);
    stmt.run(task.id, task.category, task.priority, task.status, task.createdAt, JSON.stringify(task));
  },

  updateManualTaskStatus(id: string, status: string, note?: string) {
    const row = db.prepare("SELECT data FROM manual_tasks WHERE id = ?").get(id) as { data: string } | undefined;
    if (row) {
      const task = JSON.parse(row.data);
      task.status = status;
      if (note) task.completionNote = note;
      if (status === 'COMPLETED') {
        task.completedAt = 'هم‌اکنون';
      }
      this.saveManualTask(task);
    }
  },

  // Products & Stock
  getProducts(): CanonicalProduct[] {
    const rows = db.prepare("SELECT data FROM products").all() as { data: string }[];
    return rows.map(r => JSON.parse(r.data));
  },

  getProductById(id: string): CanonicalProduct | null {
    const row = db.prepare("SELECT data FROM products WHERE id = ?").get(id) as { data: string } | undefined;
    return row ? JSON.parse(row.data) : null;
  },

  saveProduct(prod: CanonicalProduct) {
    const totalStock = prod.supplierOffers?.reduce((s, o) => s + (o.stock || 0), 0) || 0;
    const stmt = db.prepare(`
      INSERT INTO products (id, sku, title, category, brand, retailPrice, stock, data)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        sku = excluded.sku,
        title = excluded.title,
        category = excluded.category,
        brand = excluded.brand,
        retailPrice = excluded.retailPrice,
        stock = excluded.stock,
        data = excluded.data
    `);
    stmt.run(
      prod.id,
      prod.sku,
      prod.title,
      prod.category,
      prod.brand || prod.brandFa || "",
      prod.retailPrice,
      totalStock,
      JSON.stringify(prod)
    );
  },

  saveProductsBatch(products: CanonicalProduct[]) {
    if (!Array.isArray(products) || products.length === 0) return;
    const stmt = db.prepare(`
      INSERT INTO products (id, sku, title, category, brand, retailPrice, stock, data)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        sku = excluded.sku,
        title = excluded.title,
        category = excluded.category,
        brand = excluded.brand,
        retailPrice = excluded.retailPrice,
        stock = excluded.stock,
        data = excluded.data
    `);
    db.exec("BEGIN IMMEDIATE");
    try {
      for (const prod of products) {
        const totalStock = prod.supplierOffers?.reduce((s, o) => s + (o.stock || 0), 0) || 0;
        stmt.run(
          prod.id,
          prod.sku,
          prod.title,
          prod.category,
          prod.brand || prod.brandFa || "",
          prod.retailPrice,
          totalStock,
          JSON.stringify(prod)
        );
      }
      db.exec("COMMIT");
    } catch (err) {
      try { db.exec("ROLLBACK"); } catch {}
      throw err;
    }
  },

  searchProducts(query: string): CanonicalProduct[] {
    const trimmed = query.trim().toLowerCase();
    if (!trimmed) return this.getProducts().slice(0, 5);
    const rows = db.prepare(`
      SELECT data FROM products
      WHERE LOWER(title) LIKE ? OR LOWER(category) LIKE ? OR LOWER(brand) LIKE ? OR LOWER(sku) LIKE ?
      LIMIT 10
    `).all(`%${trimmed}%`, `%${trimmed}%`, `%${trimmed}%`, `%${trimmed}%`) as { data: string }[];
    return rows.map(r => JSON.parse(r.data));
  },

  // Orders
  getOrders(): any[] {
    const rows = db.prepare("SELECT data, status FROM orders ORDER BY createdAt DESC").all() as { data: string; status: string }[];
    return rows
      .map(r => {
        try {
          const parsed = CryptoVault.decryptJson<any>(r.data);
          return parsed ? { ...parsed, status: r.status || parsed.status } : null;
        } catch {
          return null;
        }
      })
      .filter(Boolean);
  },

  lookupOrder(query: string, opts?: { allowSubstring?: boolean }): any | null {
    const clean = query.trim();
    if (!clean) return null;
    const phoneBlind = CryptoVault.blindIndex(clean);

    const row = db.prepare(`
      SELECT data, status FROM orders
      WHERE orderNumber = ? OR id = ? OR phone_blind_index = ?
      LIMIT 1
    `).get(clean, clean, phoneBlind) as { data: string; status: string } | undefined;
    if (row) {
      try {
        const parsed = CryptoVault.decryptJson<any>(row.data);
        return parsed ? { ...parsed, status: row.status || parsed.status } : null;
      } catch {
        return null;
      }
    }

    const allowSubstring = Boolean(opts?.allowSubstring);
    const cleanUpper = clean.toUpperCase();
    const allRows = db.prepare("SELECT data, status FROM orders ORDER BY createdAt DESC LIMIT 100").all() as { data: string; status: string }[];
    for (const r of allRows) {
      try {
        const parsed = CryptoVault.decryptJson<any>(r.data);
        if (!parsed) continue;
        const o = { ...parsed, status: r.status || parsed.status };
        const exactMatch =
          String(o.orderNumber || "").toUpperCase() === cleanUpper ||
          String(o.trackingCode || "").toUpperCase() === cleanUpper ||
          String(o.id || "") === clean;
        if (exactMatch) return o;
        if (
          allowSubstring &&
          (o.orderNumber?.includes(clean) ||
            o.phone?.includes(clean) ||
            o.customerName?.includes(clean) ||
            o.trackingCode?.includes(clean))
        ) {
          return o;
        }
      } catch {
        // Skip unauthenticated legacy entries
      }
    }
    return null;
  },

  /**
   * ATOMIC TRANSACTIONAL ORDER CREATION (Phase 3 & Phase 5)
   * Guaranteed:
   * - Order insert
   * - Conditional inventory decrement (checks for race-condition overselling)
   * - Financial summary update in kv_store
   * - Approvals and decision logs
   * - Outbox event record insertion
   * ALL COMMIT ATOMICALLY TOGETHER.
   * On ANY failure, full ROLLBACK is executed.
   */
  createOrderIdempotent(
    order: any,
    beforeCommit?: (persistedOrder: any) => void
  ): { order: any; reused: boolean } {
    const createdIso = order.createdAtIso || new Date().toISOString();
    order.createdAtIso = createdIso;
    const cleanIdempotencyKey =
      typeof order.idempotencyKey === "string" && order.idempotencyKey.trim()
        ? order.idempotencyKey.trim().slice(0, 128)
        : null;
    if (cleanIdempotencyKey) {
      order.idempotencyKey = cleanIdempotencyKey;
    }

    db.exec("BEGIN IMMEDIATE;");
    try {
      // 0. Check idempotency key inside lock BEFORE stock decrement
      if (cleanIdempotencyKey) {
        const existingRow = db
          .prepare("SELECT data, status FROM orders WHERE idempotency_key = ? LIMIT 1")
          .get(cleanIdempotencyKey) as { data: string; status: string } | undefined;
        if (existingRow) {
          const parsedExisting = CryptoVault.decryptJson<any>(existingRow.data);
          db.exec("COMMIT;");
          if (parsedExisting) {
            if (
              order.idempotencyFingerprint &&
              parsedExisting.idempotencyFingerprint &&
              parsedExisting.idempotencyFingerprint !== order.idempotencyFingerprint
            ) {
              const err = new Error("کلید هم‌ترازی (Idempotency Key) تکراری با سبد یا مشخصات متفاوت ارسال شده است.");
              (err as any).statusCode = 409;
              (err as any).code = "IDEMPOTENCY_KEY_PAYLOAD_MISMATCH";
              throw err;
            }
            return {
              order: { ...parsedExisting, status: existingRow.status || parsedExisting.status },
              reused: true,
            };
          }
        }
      }

      // Ensure unique collision-resistant customer-facing orderNumber
      let candidateNumber = String(order.orderNumber || `ORD-${crypto.randomInt(10000000, 99999999)}`);
      for (let attempt = 0; attempt < 8; attempt++) {
        const dup = db.prepare("SELECT id FROM orders WHERE orderNumber = ? LIMIT 1").get(candidateNumber);
        if (!dup) break;
        candidateNumber =
          attempt < 5
            ? `ORD-${crypto.randomInt(10000000, 99999999)}`
            : `ORD-${crypto.randomInt(10000000, 99999999)}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`;
      }
      order.orderNumber = candidateNumber;

      // 1. Verify and decrement exact active supplierOffer stock atomically with concurrency protection
      if (Array.isArray(order.items)) {
        for (const item of order.items) {
          const prodRow = db
            .prepare("SELECT stock, data FROM products WHERE id = ?")
            .get(item.id || item.productId) as { stock: number; data: string } | undefined;
          if (!prodRow) {
            throw new Error(`Product '${item.id || item.title}' not found in catalog.`);
          }

          const qty = Math.max(1, parseInt(item.quantity, 10) || 1);
          const prodObj: CanonicalProduct = JSON.parse(prodRow.data);
          if (prodObj.status === "UNPUBLISHED" || prodObj.status === "KILL_LIST") {
            throw new InsufficientStockError(`کالای «${prodObj.title}» در حال حاضر غیرفعال یا ناموجود است.`);
          }

          const targetOfferId = item.offerId || prodObj.selectedOfferId || prodObj.supplierOffers?.[0]?.id;
          const targetOffer = prodObj.supplierOffers?.find((off) => off.id === targetOfferId);

          if (!targetOffer || targetOffer.isActive === false || Number(targetOffer.stock || 0) < qty) {
            throw new InsufficientStockError(
              `موجودی تأمین‌کننده منتخب برای کالای «${item.title || prodObj.title}» کافی نیست (موجودی فعلی: ${Number(targetOffer?.stock || 0)}، تعداد درخواستی: ${qty}).`
            );
          }

          item.offerId = targetOffer.id;

          prodObj.supplierOffers = prodObj.supplierOffers.map((off) =>
            off.id === targetOffer.id ? { ...off, stock: Math.max(0, Number(off.stock || 0) - qty) } : off
          );

          const newTotalStock = prodObj.supplierOffers.reduce(
            (sum, off) => sum + Math.max(0, Number(off.stock || 0)),
            0
          );

          if (prodRow.stock < qty) {
            throw new InsufficientStockError(
              `موجودی کالای «${item.title || item.sku}» کافی نیست (موجودی فعلی: ${prodRow.stock}، تعداد درخواستی: ${qty}).`
            );
          }

          const updateStmt = db.prepare(`
            UPDATE products
            SET stock = ?, data = ?
            WHERE id = ? AND stock >= ?
          `);
          const res = updateStmt.run(newTotalStock, JSON.stringify(prodObj), prodObj.id, qty);
          if (res.changes === 0) {
            throw new InsufficientStockError(`موجودی کالا هم‌زمان هنگام ثبت سفارش تغییر کرد. لطفاً دوباره تلاش کنید.`);
          }
        }
      }

      // 2. Encrypt order fields (Zero-Plaintext at rest)
      const encryptedData = CryptoVault.encryptJson(order);
      const encryptedName = CryptoVault.encryptString(order.customerName || "");
      const encryptedPhone = CryptoVault.encryptString(order.phone || "");
      const phoneBlindIndex = CryptoVault.blindIndex(order.phone || "");

      const insertOrderStmt = db.prepare(`
        INSERT INTO orders (
          id, orderNumber, customerName, phone, phone_blind_index, totalAmount, status, riskScore, createdAt, created_at_iso, stock_released, financial_settled, idempotency_key, data
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?)
      `);
      insertOrderStmt.run(
        order.id,
        order.orderNumber,
        encryptedName,
        encryptedPhone,
        phoneBlindIndex,
        order.totalAmount,
        order.status,
        order.riskScore || 0,
        order.createdAt,
        createdIso,
        cleanIdempotencyKey,
        encryptedData
      );

      // 3. Do NOT credit revenue on order placement! Only increment pendingOrdersCount until PAID callback/verify.
      const sumRow = db.prepare("SELECT value FROM kv_store WHERE key = 'financial_summary'").get() as
        | { value: string }
        | undefined;
      const currentSummary: any = {
        ...INITIAL_FINANCIAL_SUMMARY,
        pendingOrdersCount: 0,
        ...(sumRow ? JSON.parse(sumRow.value) : {}),
      };
      currentSummary.pendingOrdersCount = Number(currentSummary.pendingOrdersCount || 0) + 1;
      db.prepare(`
        INSERT INTO kv_store (key, value)
        VALUES ('financial_summary', ?)
        ON CONFLICT(key) DO UPDATE SET value = excluded.value
      `).run(JSON.stringify(currentSummary));

      // 4. Record required approvals and decision logs
      if (order.requireApproval || order.status === "HIGH_RISK_HOLD") {
        const expectedProfit = Number(order.contributionProfit || 0);
        const approvalItem: ApprovalItem = {
          id: `appr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          priority: "HIGH",
          productTitle: `سفارش جدید مشتری: ${order.orderNumber} (مبلغ: ${order.totalAmount.toLocaleString()} تومان)`,
          category: "ORDERS",
          actionType: "تأیید سفارش مبلغ بالا و اعتبارسنجی ارسال",
          reason: order.approvalReason || `ارزش سفارش (${order.totalAmount.toLocaleString()} تومان) بالاتر از سقف مجاز خودکار ۵M تومان است.`,
          evidence: [
            `مبلغ کل: ${order.totalAmount.toLocaleString()} تومان`,
            `خریدار: ${order.customerName} (${order.city || "تهران"})`,
            `تعداد اقلام: ${order.items?.length || 1} عدد`,
          ],
          expectedImpact: `در صورت تأیید: ارسال فوری و سود خالص +${expectedProfit.toLocaleString()} تومان`,
          riskScore: order.riskScore || 72,
          currentValue: "وضعیت: در صف تایید ناظر (Hold)",
          proposedValue: "اقدام: تایید نهایی و صدور حواله انبار تأمین‌کننده",
          status: "PENDING",
          createdAt: "هم‌اکنون",
          ruleRefId: "rule_high_val_order",
        };

        db.prepare(`
          INSERT INTO approvals (id, status, priority, createdAt, data)
          VALUES (?, ?, ?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET status = excluded.status, data = excluded.data
        `).run(approvalItem.id, approvalItem.status, approvalItem.priority, approvalItem.createdAt, JSON.stringify(approvalItem));

        db.prepare(`
          INSERT INTO decision_logs (id, timestamp, eventTrigger, data)
          VALUES (?, ?, ?, ?)
        `).run(
          `log_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          "هم‌اکنون",
          `ثبت سفارش مبلغ بالا: ${order.orderNumber}`,
          JSON.stringify({
            id: `log_${Date.now()}`,
            timestamp: "هم‌اکنون",
            eventTrigger: `ثبت سفارش مبلغ بالا: ${order.orderNumber}`,
            decisionTaken: "توقف در صف تأیید ناظر طبق Rule Engine",
            reason: "سفارشات بالاتر از ۵ میلیون تومان نیازمند تایید دستی ناظر هستند.",
            status: "APPROVED_BY_OPERATOR"
          })
        );
      }

      // 5. ATOMIC TRANSACTIONAL OUTBOX WRITE (Phase 5)
      const nowIso = new Date().toISOString();
      const insertOutboxStmt = db.prepare(`
        INSERT INTO outbox_events (
          id, topic, schema_version, payload, status, next_retry_at, created_at
        ) VALUES (?, ?, ?, ?, 'PENDING', ?, ?)
      `);

      insertOutboxStmt.run(
        `evt_ord_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        "order:created",
        1,
        JSON.stringify({
          orderId: order.id,
          orderNumber: order.orderNumber,
          totalAmount: order.totalAmount,
          phoneEnc: order.phone ? CryptoVault.encryptString(String(order.phone)) : "",
          status: order.status,
          requireApproval: order.requireApproval,
          createdAt: order.createdAt
        }),
        nowIso,
        nowIso
      );

      if (order.requireApproval || order.status === "HIGH_RISK_HOLD") {
        insertOutboxStmt.run(
          `evt_risk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          "order:high_risk",
          1,
          JSON.stringify({
            orderId: order.id,
            orderNumber: order.orderNumber,
            totalAmount: order.totalAmount,
            riskScore: order.riskScore,
            reason: order.approvalReason
          }),
          nowIso,
          nowIso
        );
      }

      // Let domain services add encrypted order-bound snapshots inside this same transaction.
      beforeCommit?.(order);
      db.exec("COMMIT;");
      return { order, reused: false };
    } catch (err: any) {
      try {
        db.exec("ROLLBACK;");
      } catch {
        // Ignore rollback if transaction closed
      }
      if (cleanIdempotencyKey && String(err?.message || "").includes("idempotency_key")) {
        const raced = db
          .prepare("SELECT data, status FROM orders WHERE idempotency_key = ? LIMIT 1")
          .get(cleanIdempotencyKey) as { data: string; status: string } | undefined;
        if (raced) {
          const parsed = CryptoVault.decryptJson<any>(raced.data);
          if (parsed) {
            return { order: { ...parsed, status: raced.status || parsed.status }, reused: true };
          }
        }
      }
      throw err;
    }
  },

  createOrder(order: any): any {
    return this.createOrderIdempotent(order).order;
  },

  updateOrderStatus(id: string, status: string): boolean {
    db.exec("BEGIN IMMEDIATE;");
    try {
      const row = db
        .prepare("SELECT id, data FROM orders WHERE id = ? OR orderNumber = ? LIMIT 1")
        .get(id, id) as { id: string; data: string } | undefined;
      if (!row) {
        db.exec("ROLLBACK;");
        return false;
      }
      let nextEncrypted = row.data;
      if (row.data) {
        const decrypted = CryptoVault.decryptJson<any>(row.data, null);
        if (decrypted && typeof decrypted === "object") {
          decrypted.status = status;
          nextEncrypted = CryptoVault.encryptJson(decrypted);
        }
      }
      db.prepare("UPDATE orders SET status = ?, data = ? WHERE id = ?").run(status, nextEncrypted, row.id);
      db.exec("COMMIT;");
      return true;
    } catch (err) {
      db.exec("ROLLBACK;");
      throw err;
    }
  },

  expireUnpaidOrders(ttlMinutes: number = 30): { cancelledCount: number } {
    const cutoffIso = new Date(Date.now() - ttlMinutes * 60 * 1000).toISOString();
    const expiredRows = db
      .prepare(`
        SELECT id, status, stock_released, data
        FROM orders
        WHERE status = 'PENDING_PAYMENT'
          AND created_at_iso IS NOT NULL
          AND created_at_iso <= ?
      `)
      .all(cutoffIso) as Array<{ id: string; status: string; stock_released: number; data: string | null }>;

    if (expiredRows.length === 0) {
      return { cancelledCount: 0 };
    }

    let cancelledCount = 0;
    db.exec("BEGIN IMMEDIATE;");
    try {
      for (const row of expiredRows) {
        if (paymentStateMachine.cancelExpiredOrderInTx(db, row, "Unpaid order TTL expired")) {
          cancelledCount += 1;
        }
      }
      db.exec("COMMIT;");
      if (cancelledCount > 0) {
        console.log(`[OrderExpiry] Released stock & cancelled ${cancelledCount} expired unpaid order(s).`);
      }
      return { cancelledCount };
    } catch (err) {
      db.exec("ROLLBACK;");
      throw err;
    }
  },

  deleteOrderById(id: string): boolean {
    db.exec("BEGIN IMMEDIATE;");
    try {
      const row = db
        .prepare("SELECT id, status, stock_released, financial_settled, data, totalAmount FROM orders WHERE id = ? OR orderNumber = ? LIMIT 1")
        .get(id, id) as any;
      if (!row) {
        db.exec("ROLLBACK;");
        return false;
      }
      if ((row.status === "PENDING_PAYMENT" || row.status === "HIGH_RISK_HOLD") && Number(row.stock_released || 0) === 0) {
        paymentStateMachine.restockOrderItems(db, row.id, row.data);
        const sumRow = db.prepare("SELECT value FROM kv_store WHERE key = 'financial_summary'").get() as
          | { value: string }
          | undefined;
        if (sumRow) {
          const current = { ...INITIAL_FINANCIAL_SUMMARY, ...JSON.parse(sumRow.value) };
          current.pendingOrdersCount = Math.max(0, Number(current.pendingOrdersCount || 0) - 1);
          db.prepare("UPDATE kv_store SET value = ? WHERE key = 'financial_summary'").run(JSON.stringify(current));
        }
      }
      db.prepare("DELETE FROM payment_transactions WHERE order_id = ?").run(row.id);
      const res = db.prepare("DELETE FROM orders WHERE id = ?").run(row.id);
      db.exec("COMMIT;");
      return Number(res.changes) > 0;
    } catch (err) {
      db.exec("ROLLBACK;");
      throw err;
    }
  },

  // Rules & Matrix
  saveRules(rules: BusinessRule[]) {
    const stmt = db.prepare(`
      INSERT INTO rules (id, name, category, isEnabled, data)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        name = excluded.name,
        category = excluded.category,
        isEnabled = excluded.isEnabled,
        data = excluded.data
    `);
    for (const r of rules) {
      stmt.run(r.id, r.name, r.category, r.isEnabled ? 1 : 0, JSON.stringify(r));
    }
  },

  updateRule(id: string, patch: Partial<BusinessRule>): BusinessRule | null {
    const row = db.prepare("SELECT data FROM rules WHERE id = ?").get(id) as { data: string } | undefined;
    if (!row) return null;
    const rule = { ...JSON.parse(row.data), ...patch };
    db.prepare(`
      UPDATE rules SET name = ?, category = ?, isEnabled = ?, data = ? WHERE id = ?
    `).run(rule.name, rule.category, rule.isEnabled ? 1 : 0, JSON.stringify(rule), id);
    return rule;
  },

  saveAutomationMatrix(matrix: AutomationMatrix) {
    db.prepare(`
      INSERT INTO kv_store (key, value)
      VALUES ('automation_matrix', ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value
    `).run(JSON.stringify(matrix));
  },

  createApproval(item: ApprovalItem): ApprovalItem {
    db.prepare(`
      INSERT INTO approvals (id, status, priority, createdAt, data)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET status = excluded.status, priority = excluded.priority, data = excluded.data
    `).run(item.id, item.status, item.priority, item.createdAt, JSON.stringify(item));
    return item;
  },

  addDecisionLog(log: DecisionLog): DecisionLog {
    db.prepare(`
      INSERT INTO decision_logs (id, timestamp, eventTrigger, data)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET timestamp = excluded.timestamp, eventTrigger = excluded.eventTrigger, data = excluded.data
    `).run(log.id, log.timestamp, log.eventTrigger, JSON.stringify(log));
    return log;
  },

  updateApprovalStatus(
    id: string,
    status: "APPROVED" | "REJECTED",
    outcomeReason?: string,
    payloadOverride?: { proposedRetailPrice?: number; proposedAdBudgetDaily?: number }
  ): { item: ApprovalItem | null; updatedProduct: CanonicalProduct | null } {
    db.exec("BEGIN IMMEDIATE");
    try {
      const row = db.prepare("SELECT data FROM approvals WHERE id = ?").get(id) as { data: string } | undefined;
      if (!row) {
        db.exec("COMMIT");
        return { item: null, updatedProduct: null };
      }

      const item: ApprovalItem = JSON.parse(row.data);
      if (item.status !== "PENDING") {
        throw new Error("APPROVAL_ALREADY_FINALIZED");
      }
      if (payloadOverride) {
        const hasPrice = payloadOverride.proposedRetailPrice !== undefined;
        const hasBudget = payloadOverride.proposedAdBudgetDaily !== undefined;
        if (!hasPrice && !hasBudget) throw new Error("INVALID_APPROVAL_OVERRIDE");
        if (
          hasPrice &&
          (!Number.isSafeInteger(payloadOverride.proposedRetailPrice) || Number(payloadOverride.proposedRetailPrice) < 10000)
        ) {
          throw new Error("INVALID_APPROVAL_PRICE");
        }
        if (
          hasBudget &&
          (!Number.isSafeInteger(payloadOverride.proposedAdBudgetDaily) || Number(payloadOverride.proposedAdBudgetDaily) < 0)
        ) {
          throw new Error("INVALID_APPROVAL_AD_BUDGET");
        }
        if (item.payload?.kind !== "PRICE_AND_AD_SURGE") {
          throw new Error("APPROVAL_OVERRIDE_NOT_SUPPORTED");
        }
      }

      let updatedProduct: CanonicalProduct | null = null;
      if (status === "APPROVED" && item.payload?.kind === "PRICE_AND_AD_SURGE") {
        const existingProd = this.getProductById(item.payload.productId);
        if (!existingProd) throw new Error("APPROVAL_PRODUCT_MISSING");

        const requestedPrice = payloadOverride?.proposedRetailPrice ??
          Number(item.payload.proposedRetailPrice ?? existingProd.retailPrice);
        const requestedAd = payloadOverride?.proposedAdBudgetDaily ??
          Number(item.payload.proposedAdBudgetDaily ?? existingProd.adBudgetDaily ?? 0);
        if (!Number.isFinite(requestedPrice) || !Number.isSafeInteger(Math.round(requestedPrice)) || requestedPrice < 10000) {
          throw new Error("INVALID_APPROVAL_PRICE");
        }
        if (!Number.isFinite(requestedAd) || !Number.isSafeInteger(Math.round(requestedAd)) || requestedAd < 0) {
          throw new Error("INVALID_APPROVAL_AD_BUDGET");
        }

        const nextPrice = Math.round(requestedPrice);
        const nextAd = Math.round(requestedAd);
        item.payload.proposedRetailPrice = nextPrice;
        item.payload.proposedAdBudgetDaily = nextAd;
        const nextProd: CanonicalProduct = {
          ...existingProd,
          retailPrice: nextPrice,
          adBudgetDaily: nextAd,
          updatedAt: new Date().toISOString(),
        };
        this.saveProduct(nextProd);
        updatedProduct = nextProd;
      }

      item.status = status;
      const updateResult = db.prepare(
        `UPDATE approvals SET status = ?, data = ? WHERE id = ? AND status = 'PENDING'`
      ).run(status, JSON.stringify(item), id);
      if (Number(updateResult.changes) !== 1) {
        throw new Error("APPROVAL_ALREADY_FINALIZED");
      }

      const logId = `log_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      this.addDecisionLog({
        id: logId,
        timestamp: "هم‌اکنون",
        eventTrigger: `تعیین تکلیف ناظر بر آیتم: ${item.actionType}`,
        decisionTaken:
          status === "APPROVED"
            ? updatedProduct
              ? `تأیید و اعمال روی کالا: قیمت ${updatedProduct.retailPrice.toLocaleString()} تومان | بودجه تبلیغ ${(updatedProduct.adBudgetDaily || 0).toLocaleString()} تومان`
              : "تأیید اقدام توسط ناظر (Approved)"
            : "رد اقدام توسط ناظر (Rejected)",
        reason: outcomeReason || item.reason,
        evidence: item.evidence || [],
        ruleMatched: item.ruleRefId || "Human Supervisor Approval",
        status: status === "APPROVED" ? "APPROVED_BY_OPERATOR" : "REJECTED_BY_OPERATOR",
        outcome:
          status === "APPROVED"
            ? updatedProduct
              ? "تغییر قیمت و بودجه تبلیغ پس از تأیید انسانی در کاتالوگ ذخیره شد."
              : "اقدام تأیید شد."
            : "پیشنهاد افزایش رد شد و مقادیر فعلی دست‌نخورده باقی ماند.",
      });

      db.exec("COMMIT");
      return { item, updatedProduct };
    } catch (error) {
      try {
        db.exec("ROLLBACK");
      } catch {
        // Preserve the original failure; SQLite may already have rolled back.
      }
      throw error;
    }
  },

  // Site Config & CMS
  getSiteConfig(): SiteConfig {
    const row = db.prepare("SELECT value FROM kv_store WHERE key = 'site_config'").get() as { value: string } | undefined;
    return row ? mergeSiteConfig(JSON.parse(row.value)) : INITIAL_SITE_CONFIG;
  },

  saveSiteConfig(config: SiteConfig) {
    const normalized = mergeSiteConfig(config);
    db.prepare(`
      INSERT INTO kv_store (key, value)
      VALUES ('site_config', ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value
    `).run(JSON.stringify(normalized));
  },

  saveBlogPost(post: BlogPost) {
    db.prepare(`
      INSERT INTO blog_posts (id, slug, title, data)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET slug = excluded.slug, title = excluded.title, data = excluded.data
    `).run(post.id, post.slug, post.title, JSON.stringify(post));
  },

  deleteBlogPost(id: string) {
    db.prepare("DELETE FROM blog_posts WHERE id = ?").run(id);
  },

  saveStaticPage(page: StaticPage) {
    db.prepare(`
      INSERT INTO static_pages (id, slug, title, data)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET slug = excluded.slug, title = excluded.title, data = excluded.data
    `).run(page.id, page.slug, page.title, JSON.stringify(page));
  },

  saveCategory(cat: CategoryDetail) {
    db.prepare(`
      INSERT INTO categories (id, slug, name, data)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET slug = excluded.slug, name = excluded.name, data = excluded.data
    `).run(cat.id, cat.slug, cat.name, JSON.stringify(cat));
  },

  // Customer Memory & Privacy Hub (Zero-Plaintext at Rest)
  getCustomerMemory(customerId: string) {
    const blind = CryptoVault.blindIndex(customerId);
    const row = db.prepare(`
      SELECT data FROM customer_memory
      WHERE blind_hash = ? OR id = ?
      LIMIT 1
    `).get(blind, customerId) as { data: string } | undefined;

    if (!row) return null;
    return CryptoVault.decryptJson(row.data, null);
  },

  saveCustomerMemory(customerId: string, memory: any) {
    const blind = CryptoVault.blindIndex(customerId);
    const encryptedData = CryptoVault.encryptJson(memory);
    const updatedAt = new Date().toISOString();

    db.prepare(`
      INSERT INTO customer_memory (id, customer_id, blind_hash, data, updated_at)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at
    `).run(customerId, CryptoVault.encryptString(customerId), blind, encryptedData, updatedAt);
    return memory;
  },

  resetCustomerMemory(customerId: string) {
    const blind = CryptoVault.blindIndex(customerId);
    db.prepare(`
      DELETE FROM customer_memory WHERE blind_hash = ? OR id = ?
    `).run(blind, customerId);
    return { success: true, customerId };
  },

  // Webhooks
  getWebhooks() {
    return db.prepare("SELECT * FROM webhooks").all() as any[];
  },

  addWebhook(name: string, url: string) {
    const id = `wh_${Date.now()}`;
    const createdAt = new Date().toISOString();
    db.prepare(`
      INSERT INTO webhooks (id, name, url, enabled, createdAt)
      VALUES (?, ?, ?, 1, ?)
    `).run(id, name, url, createdAt);
    return { id, name, url, enabled: 1, createdAt };
  },

  deleteWebhook(id: string) {
    db.prepare("DELETE FROM webhooks WHERE id = ?").run(id);
  },

  // Integrations
  getIntegration(provider: string) {
    const row = db.prepare("SELECT * FROM integrations WHERE provider = ?").get(provider) as any;
    if (row) {
      return {
        id: row.id,
        provider: row.provider,
        config: CryptoVault.decryptJson(row.config, {}),
        updatedAt: row.updatedAt
      };
    }
    return null;
  },

  saveIntegration(provider: string, config: any) {
    const updatedAt = new Date().toISOString();
    const encryptedConfig = CryptoVault.encryptJson(config);
    db.prepare(`
      INSERT INTO integrations (id, provider, config, updatedAt)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET config = excluded.config, updatedAt = excluded.updatedAt
    `).run(provider, provider, encryptedConfig, updatedAt);
    return { provider, config, updatedAt };
  },

  // Generic KV Store helpers for structured integration configs
  getKvJson<T>(key: string, fallback: T): T {
    const row = db.prepare("SELECT value FROM kv_store WHERE key = ? LIMIT 1").get(key) as { value: string } | undefined;
    if (!row) return fallback;
    try {
      return JSON.parse(row.value) as T;
    } catch {
      return fallback;
    }
  },

  setKvJson<T>(key: string, value: T): T {
    db.prepare(`
      INSERT INTO kv_store (key, value)
      VALUES (?, ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value
    `).run(key, JSON.stringify(value));
    return value;
  },

  // Scheduled Social Posts Queue (Encrypted Payload at Rest)
  createScheduledSocialPost(input: {
    channels: string[];
    payload: Record<string, any>;
    scheduledAt: string;
  }) {
    const id = `soc_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const nowIso = new Date().toISOString();
    const encrypted = CryptoVault.encryptJson(input.payload);
    db.prepare(`
      INSERT INTO scheduled_social_posts (
        id, channels_json, payload_encrypted, status, scheduled_at, created_at
      ) VALUES (?, ?, ?, 'SCHEDULED', ?, ?)
    `).run(id, JSON.stringify(input.channels), encrypted, input.scheduledAt, nowIso);
    return {
      id,
      channels: input.channels,
      payload: input.payload,
      status: "SCHEDULED" as const,
      scheduledAt: input.scheduledAt,
      publishedAt: null as string | null,
      results: null as any,
      lastError: null as string | null,
      createdAt: nowIso,
    };
  },

  listScheduledSocialPosts(limit: number = 50) {
    const rows = db.prepare(`
      SELECT id, channels_json, payload_encrypted, status, scheduled_at, published_at, results_json, last_error, created_at
      FROM scheduled_social_posts
      ORDER BY created_at DESC
      LIMIT ?
    `).all(limit) as any[];

    return rows.map((row) => ({
      id: row.id,
      channels: (() => {
        try { return JSON.parse(row.channels_json); } catch { return []; }
      })(),
      payload: CryptoVault.decryptJson(row.payload_encrypted, {}),
      status: row.status,
      scheduledAt: row.scheduled_at,
      publishedAt: row.published_at || null,
      results: (() => {
        try { return row.results_json ? JSON.parse(row.results_json) : null; } catch { return null; }
      })(),
      lastError: row.last_error || null,
      createdAt: row.created_at,
    }));
  },

  claimDueScheduledSocialPosts(nowIso: string, limit: number = 5) {
    const candidates = db.prepare(`
      SELECT id, channels_json, payload_encrypted, scheduled_at
      FROM scheduled_social_posts
      WHERE status = 'SCHEDULED' AND scheduled_at <= ?
      ORDER BY scheduled_at ASC
      LIMIT ?
    `).all(nowIso, limit) as any[];

    const claimed: Array<{ id: string; channels: string[]; payload: any; scheduledAt: string }> = [];
    for (const row of candidates) {
      const res = db.prepare(`
        UPDATE scheduled_social_posts
        SET status = 'PROCESSING'
        WHERE id = ? AND status = 'SCHEDULED'
      `).run(row.id);
      if (Number(res.changes) > 0) {
        claimed.push({
          id: row.id,
          channels: (() => {
            try { return JSON.parse(row.channels_json); } catch { return []; }
          })(),
          payload: CryptoVault.decryptJson(row.payload_encrypted, {}),
          scheduledAt: row.scheduled_at,
        });
      }
    }
    return claimed;
  },

  completeScheduledSocialPost(
    id: string,
    status: "PUBLISHED" | "FAILED",
    results: any,
    lastError?: string | null
  ) {
    const nowIso = status === "PUBLISHED" ? new Date().toISOString() : null;
    db.prepare(`
      UPDATE scheduled_social_posts
      SET status = ?,
          published_at = COALESCE(?, published_at),
          results_json = ?,
          last_error = ?
      WHERE id = ?
    `).run(status, nowIso, JSON.stringify(results ?? null), lastError || null, id);
  },

  deleteScheduledSocialPost(id: string): boolean {
    const res = db.prepare(`
      DELETE FROM scheduled_social_posts WHERE id = ? AND status != 'PROCESSING'
    `).run(id);
    return Number(res.changes) > 0;
  },

  // Support Chat Sessions (Zero-Plaintext Encrypted & Isolated per User ID / Phone)
  getSupportSessionsByOwner(ownerKey: string): any[] {
    const cleanKey = String(ownerKey || "").trim();
    if (!cleanKey) return [];
    const blind = CryptoVault.blindIndex(cleanKey);
    const rows = db.prepare(`
      SELECT data_encrypted, updated_at FROM support_sessions
      WHERE phone_blind_index = ?
      ORDER BY updated_at DESC
      LIMIT 50
    `).all(blind) as Array<{ data_encrypted: string; updated_at: string }>;

    return rows
      .map(row => {
        try {
          return CryptoVault.decryptJson(row.data_encrypted, null);
        } catch {
          return null;
        }
      })
      .filter(Boolean);
  },

  getSupportSessionsByPhone(phone: string): any[] {
    return this.getSupportSessionsByOwner(phone);
  },

  getSupportSessionById(id: string): any | null {
    const row = db.prepare(`
      SELECT data_encrypted FROM support_sessions WHERE id = ? LIMIT 1
    `).get(id) as { data_encrypted: string } | undefined;
    if (!row) return null;
    return CryptoVault.decryptJson(row.data_encrypted, null);
  },

  saveSupportSession(session: any): any {
    const nowIso = new Date().toISOString();
    const normalizedPhone = String(session.phone || "").trim();
    const ownerKey = String(session.ownerKey || normalizedPhone || session.visitorId || "").trim();
    const blind = CryptoVault.blindIndex(ownerKey);
    const ownerEncrypted = CryptoVault.encryptString(ownerKey);
    const createdAt = session.createdAt || nowIso;
    const updatedAt = session.updatedAt || nowIso;
    const payload = {
      ...session,
      ownerKey,
      phone: normalizedPhone,
      createdAt,
      updatedAt
    };
    const encryptedData = CryptoVault.encryptJson(payload);

    db.prepare(`
      INSERT INTO support_sessions (
        id, phone_blind_index, phone_encrypted, customer_name, title, active_flow, status, data_encrypted, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        phone_blind_index = excluded.phone_blind_index,
        phone_encrypted = excluded.phone_encrypted,
        customer_name = excluded.customer_name,
        title = excluded.title,
        active_flow = excluded.active_flow,
        status = excluded.status,
        data_encrypted = excluded.data_encrypted,
        updated_at = excluded.updated_at
    `).run(
      payload.id,
      blind,
      ownerEncrypted,
      payload.customerName || "",
      payload.title || "گفتگوی پشتیبانی",
      payload.flowState?.flow || null,
      payload.status || "ACTIVE",
      encryptedData,
      createdAt,
      updatedAt
    );

    return payload;
  },

  deleteSupportSessionsByOwner(ownerKey: string): number {
    const cleanKey = String(ownerKey || "").trim();
    if (!cleanKey) return 0;
    const blind = CryptoVault.blindIndex(cleanKey);
    const result = db.prepare(`
      DELETE FROM support_sessions WHERE phone_blind_index = ?
    `).run(blind);
    return Number(result?.changes || 0);
  },

  deleteSupportSessionsByPhone(phone: string): number {
    return this.deleteSupportSessionsByOwner(phone);
  },

  // Admin Configurable Storefront / Profile Field Toggles
  getStoreFeatureSettings(): {
    enableNationalId: boolean;
    requireNationalId: boolean;
    enableEmail: boolean;
    enablePostalCode: boolean;
    requirePostalCode: boolean;
  } {
    const defaults = {
      enableNationalId: true,
      requireNationalId: false,
      enableEmail: true,
      enablePostalCode: true,
      requirePostalCode: false,
    };
    const row = db.prepare("SELECT value FROM kv_store WHERE key = 'store_feature_settings'").get() as { value: string } | undefined;
    if (!row) return defaults;
    try {
      const parsed = JSON.parse(row.value);
      const isV2 = parsed && parsed.schemaVersion === 2;
      return {
        enableNationalId: typeof parsed.enableNationalId === "boolean" ? parsed.enableNationalId : defaults.enableNationalId,
        requireNationalId: isV2 && typeof parsed.requireNationalId === "boolean" ? parsed.requireNationalId : defaults.requireNationalId,
        enableEmail: typeof parsed.enableEmail === "boolean" ? parsed.enableEmail : defaults.enableEmail,
        enablePostalCode: typeof parsed.enablePostalCode === "boolean" ? parsed.enablePostalCode : defaults.enablePostalCode,
        requirePostalCode: typeof parsed.requirePostalCode === "boolean" ? parsed.requirePostalCode : defaults.requirePostalCode,
      };
    } catch {
      return defaults;
    }
  },

  saveStoreFeatureSettings(patch: Partial<{
    enableNationalId: boolean;
    requireNationalId: boolean;
    enableEmail: boolean;
    enablePostalCode: boolean;
    requirePostalCode: boolean;
  }>) {
    const next = {
      ...this.getStoreFeatureSettings(),
      schemaVersion: 2,
      ...(typeof patch.enableNationalId === "boolean" ? { enableNationalId: patch.enableNationalId } : {}),
      ...(typeof patch.requireNationalId === "boolean" ? { requireNationalId: patch.requireNationalId } : {}),
      ...(typeof patch.enableEmail === "boolean" ? { enableEmail: patch.enableEmail } : {}),
      ...(typeof patch.enablePostalCode === "boolean" ? { enablePostalCode: patch.enablePostalCode } : {}),
      ...(typeof patch.requirePostalCode === "boolean" ? { requirePostalCode: patch.requirePostalCode } : {}),
    };
    db.prepare(`
      INSERT INTO kv_store (key, value)
      VALUES ('store_feature_settings', ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value
    `).run(JSON.stringify(next));
    const { schemaVersion: _v, ...publicSettings } = next;
    return publicSettings;
  },

  // Customer Accounts (Phone-Keyed Username & Encrypted Profile, Zero-Plaintext at Rest)
  getCustomerAccountByPhone(phone: string): {
    username: string;
    phone: string;
    preferredName: string;
    fullName: string;
    email: string;
    nationalId: string;
    addresses: any[];
    accountType: "GUEST_1Y" | "VERIFIED";
    isVerified: boolean;
    verifiedAt?: string;
    expiresAt?: string;
    createdAt: string;
    updatedAt: string;
  } | null {
    const normalizedPhone = phone.trim();
    const blind = CryptoVault.blindIndex(normalizedPhone);
    const row = db.prepare(`
      SELECT phone_encrypted, preferred_name_encrypted, full_name_encrypted,
             email_encrypted, national_id_encrypted, addresses_encrypted,
             account_type, is_verified, verified_at, expires_at,
             created_at, updated_at
      FROM customer_accounts
      WHERE phone_blind_index = ?
      LIMIT 1
    `).get(blind) as any;

    if (!row) return null;

    // Enforce 1-year retention expiry on unverified guest accounts
    if (!row.is_verified && row.expires_at && new Date(row.expires_at).getTime() < Date.now()) {
      db.prepare("DELETE FROM customer_accounts WHERE phone_blind_index = ?").run(blind);
      return null;
    }

    const decryptedAddresses = row.addresses_encrypted
      ? CryptoVault.decryptJson(row.addresses_encrypted, [])
      : [];

    const accountPhone = CryptoVault.decryptString(row.phone_encrypted) || normalizedPhone;

    return {
      username: accountPhone,
      phone: accountPhone,
      preferredName: row.preferred_name_encrypted ? CryptoVault.decryptString(row.preferred_name_encrypted) : "",
      fullName: row.full_name_encrypted ? CryptoVault.decryptString(row.full_name_encrypted) : "",
      email: row.email_encrypted ? CryptoVault.decryptString(row.email_encrypted) : "",
      nationalId: row.national_id_encrypted ? CryptoVault.decryptString(row.national_id_encrypted) : "",
      addresses: Array.isArray(decryptedAddresses) ? decryptedAddresses : [],
      accountType: row.is_verified ? "VERIFIED" : "GUEST_1Y",
      isVerified: Boolean(row.is_verified),
      verifiedAt: row.verified_at || undefined,
      expiresAt: row.is_verified ? undefined : (row.expires_at || undefined),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  },

  identifyOrCreateCustomerAccount(phone: string) {
    const normalizedPhone = phone.trim();
    const existing = this.getCustomerAccountByPhone(normalizedPhone);
    if (existing) {
      return { isNew: false, account: existing };
    }

    // Check if phone has any previous order or support session so we hydrate fullName and avoid treating returning phones as brand new
    let orderName = "";
    let hasHistoricalActivity = false;
    try {
      const priorOrder = this.lookupOrder(normalizedPhone);
      if (priorOrder) {
        hasHistoricalActivity = true;
        if (priorOrder.customerName) {
          orderName = String(priorOrder.customerName).trim().slice(0, 80);
        }
      }
      if (!hasHistoricalActivity) {
        const priorSessions = this.getSupportSessionsByOwner(normalizedPhone);
        if (priorSessions.length > 0) {
          hasHistoricalActivity = true;
        }
      }
    } catch {}

    const now = new Date();
    const nowIso = now.toISOString();
    const oneYearLaterIso = new Date(now.getTime() + 365 * 24 * 60 * 60 * 1000).toISOString();
    const blind = CryptoVault.blindIndex(normalizedPhone);
    const phoneEnc = CryptoVault.encryptString(normalizedPhone);
    const fullNameEnc = orderName ? CryptoVault.encryptString(orderName) : "";

    db.prepare(`
      INSERT INTO customer_accounts (
        phone_blind_index, phone_encrypted, preferred_name_encrypted, full_name_encrypted,
        email_encrypted, national_id_encrypted, addresses_encrypted,
        account_type, is_verified, verified_at, expires_at, created_at, updated_at
      ) VALUES (?, ?, '', ?, '', '', '', 'GUEST_1Y', 0, NULL, ?, ?, ?)
      ON CONFLICT(phone_blind_index) DO NOTHING
    `).run(blind, phoneEnc, fullNameEnc, oneYearLaterIso, nowIso, nowIso);

    return {
      isNew: !hasHistoricalActivity,
      account: {
        username: normalizedPhone,
        phone: normalizedPhone,
        preferredName: "",
        fullName: orderName,
        email: "",
        nationalId: "",
        addresses: [] as any[],
        accountType: "GUEST_1Y" as const,
        isVerified: false,
        expiresAt: oneYearLaterIso,
        createdAt: nowIso,
        updatedAt: nowIso,
      },
    };
  },

  updateCustomerAccountProfile(
    phone: string,
    updates: {
      preferredName?: string;
      fullName?: string;
      email?: string;
      nationalId?: string;
      addresses?: any[];
      keepOneYearGuest?: boolean;
    }
  ) {
    const normalizedPhone = phone.trim();
    const current = this.identifyOrCreateCustomerAccount(normalizedPhone).account;

    const nextPreferred = typeof updates.preferredName === "string"
      ? updates.preferredName.trim().slice(0, 60)
      : current.preferredName;
    const nextFull = typeof updates.fullName === "string"
      ? updates.fullName.trim().slice(0, 80)
      : (current.fullName || nextPreferred);
    const nextEmail = typeof updates.email === "string"
      ? updates.email.trim().toLowerCase().slice(0, 120)
      : current.email;
    const nextNationalId = typeof updates.nationalId === "string"
      ? updates.nationalId.trim().slice(0, 15)
      : current.nationalId;
    const nextAddresses = Array.isArray(updates.addresses)
      ? updates.addresses.slice(0, 15)
      : current.addresses;

    const now = new Date();
    const nowIso = now.toISOString();
    const nextExpiresAt = current.isVerified
      ? null
      : (updates.keepOneYearGuest || !current.expiresAt
        ? new Date(now.getTime() + 365 * 24 * 60 * 60 * 1000).toISOString()
        : current.expiresAt);

    const blind = CryptoVault.blindIndex(normalizedPhone);
    db.prepare(`
      UPDATE customer_accounts
      SET preferred_name_encrypted = ?,
          full_name_encrypted = ?,
          email_encrypted = ?,
          national_id_encrypted = ?,
          addresses_encrypted = ?,
          expires_at = ?,
          updated_at = ?
      WHERE phone_blind_index = ?
    `).run(
      nextPreferred ? CryptoVault.encryptString(nextPreferred) : "",
      nextFull ? CryptoVault.encryptString(nextFull) : "",
      nextEmail ? CryptoVault.encryptString(nextEmail) : "",
      nextNationalId ? CryptoVault.encryptString(nextNationalId) : "",
      nextAddresses.length > 0 ? CryptoVault.encryptJson(nextAddresses) : "",
      nextExpiresAt,
      nowIso,
      blind
    );

    return this.getCustomerAccountByPhone(normalizedPhone)!;
  },

  updateCustomerAccountName(phone: string, preferredName: string, fullName?: string) {
    return this.updateCustomerAccountProfile(phone, { preferredName, fullName });
  },

  // OTP Challenge Management (Hashed OTP + Rate Cooldown + Attempt Cap)
  getOtpCooldownSeconds(phone: string): number {
    const blind = CryptoVault.blindIndex(phone.trim());
    const row = db.prepare(`
      SELECT last_sent_at FROM otp_verifications WHERE phone_blind_index = ? LIMIT 1
    `).get(blind) as { last_sent_at: string } | undefined;
    if (!row?.last_sent_at) return 0;
    const elapsedSec = Math.floor((Date.now() - new Date(row.last_sent_at).getTime()) / 1000);
    return elapsedSec < 60 ? 60 - elapsedSec : 0;
  },

  createOtpChallenge(phone: string, code: string) {
    const normalizedPhone = phone.trim();
    const blind = CryptoVault.blindIndex(normalizedPhone);
    const otpHash = CryptoVault.blindIndex(`otp:${normalizedPhone}:${code}`);
    const now = new Date();
    const nowIso = now.toISOString();
    const expiresAt = new Date(now.getTime() + 180 * 1000).toISOString(); // 3 minutes validity

    db.prepare(`
      INSERT INTO otp_verifications (phone_blind_index, otp_hash, expires_at, attempts, last_sent_at)
      VALUES (?, ?, ?, 0, ?)
      ON CONFLICT(phone_blind_index) DO UPDATE SET
        otp_hash = excluded.otp_hash,
        expires_at = excluded.expires_at,
        attempts = 0,
        last_sent_at = excluded.last_sent_at
    `).run(blind, otpHash, expiresAt, nowIso);

    return { expiresAt };
  },

  verifyOtpChallenge(phone: string, code: string): {
    ok: boolean;
    error?: string;
    account?: ReturnType<typeof CommerceDB.getCustomerAccountByPhone>;
  } {
    const normalizedPhone = phone.trim();
    const blind = CryptoVault.blindIndex(normalizedPhone);
    const row = db.prepare(`
      SELECT otp_hash, expires_at, attempts FROM otp_verifications WHERE phone_blind_index = ? LIMIT 1
    `).get(blind) as { otp_hash: string; expires_at: string; attempts: number } | undefined;

    if (!row) {
      return { ok: false, error: "کد تاییدی برای این شماره ارسال نشده یا منقضی شده است." };
    }
    if (new Date(row.expires_at).getTime() < Date.now()) {
      db.prepare("DELETE FROM otp_verifications WHERE phone_blind_index = ?").run(blind);
      return { ok: false, error: "اعتبار کد تایید به پایان رسیده است. لطفاً دوباره کد بگیرید." };
    }
    if (row.attempts >= 5) {
      return { ok: false, error: "تعداد تلاش‌های اشتباه بیش از حد مجاز بوده است. لطفاً کمی بعد کد جدید بگیرید." };
    }

    const candidateHash = CryptoVault.blindIndex(`otp:${normalizedPhone}:${code.trim()}`);
    if (candidateHash !== row.otp_hash) {
      db.prepare("UPDATE otp_verifications SET attempts = attempts + 1 WHERE phone_blind_index = ?").run(blind);
      return { ok: false, error: "کد تایید واردشده صحیح نیست." };
    }

    // Valid OTP: delete challenge & upgrade customer_accounts to VERIFIED permanent account
    db.prepare("DELETE FROM otp_verifications WHERE phone_blind_index = ?").run(blind);
    this.identifyOrCreateCustomerAccount(normalizedPhone);
    const nowIso = new Date().toISOString();
    db.prepare(`
      UPDATE customer_accounts
      SET account_type = 'VERIFIED',
          is_verified = 1,
          verified_at = ?,
          expires_at = NULL,
          updated_at = ?
      WHERE phone_blind_index = ?
    `).run(nowIso, nowIso, blind);

    return {
      ok: true,
      account: this.getCustomerAccountByPhone(normalizedPhone),
    };
  },

  // Suppliers & Calendar Campaigns CRUD
  getSuppliers(): Supplier[] {
    const rows = db.prepare("SELECT data FROM suppliers").all() as { data: string }[];
    return rows.map((r) => JSON.parse(r.data));
  },

  saveSupplier(sup: Supplier) {
    db.prepare(`
      INSERT INTO suppliers (id, name, code, data)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        name = excluded.name,
        code = excluded.code,
        data = excluded.data
    `).run(sup.id, sup.name, sup.code, JSON.stringify(sup));
  },

  getCalendarEvents(): CalendarEvent[] {
    const rows = db.prepare("SELECT data FROM calendar_events").all() as { data: string }[];
    return rows.map((r) => JSON.parse(r.data));
  },

  saveCalendarEvent(ev: CalendarEvent) {
    db.prepare(`
      INSERT INTO calendar_events (id, date, data)
      VALUES (?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        date = excluded.date,
        data = excluded.data
    `).run(ev.id, ev.dateStr || '', JSON.stringify(ev));
  },

  // Podcast & Media Management System CRUD
  listPodcastEpisodes(): any[] {
    const rows = db.prepare(`
      SELECT data_json FROM podcast_episodes ORDER BY updated_at DESC
    `).all() as { data_json: string }[];
    return rows.map((r) => JSON.parse(r.data_json));
  },

  getPodcastEpisodeById(id: string): any | null {
    const row = db.prepare(`
      SELECT data_json FROM podcast_episodes WHERE id = ? LIMIT 1
    `).get(id) as { data_json: string } | undefined;
    return row ? JSON.parse(row.data_json) : null;
  },

  getPodcastEpisodeByArticleId(articleId: string): any | null {
    const row = db.prepare(`
      SELECT data_json FROM podcast_episodes WHERE article_id = ? LIMIT 1
    `).get(articleId) as { data_json: string } | undefined;
    return row ? JSON.parse(row.data_json) : null;
  },

  getPodcastEpisodeBySlug(slug: string): any | null {
    const row = db.prepare(`
      SELECT data_json FROM podcast_episodes WHERE article_slug = ? LIMIT 1
    `).get(slug) as { data_json: string } | undefined;
    return row ? JSON.parse(row.data_json) : null;
  },

  savePodcastEpisode(episode: any): any {
    const nowIso = new Date().toISOString();
    const updated = { ...episode, updatedAt: episode.updatedAt || nowIso };
    const status = updated.approvals?.publish?.status || 'DRAFT';
    db.prepare(`
      INSERT INTO podcast_episodes (
        id, article_id, article_slug, status, version, content_fingerprint, updated_at, data_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        article_id = excluded.article_id,
        article_slug = excluded.article_slug,
        status = excluded.status,
        version = excluded.version,
        content_fingerprint = excluded.content_fingerprint,
        updated_at = excluded.updated_at,
        data_json = excluded.data_json
    `).run(
      updated.id,
      updated.articleId,
      updated.articleSlug,
      status,
      Number(updated.version || 1),
      String(updated.contentFingerprint || ''),
      updated.updatedAt,
      JSON.stringify(updated)
    );
    return updated;
  },

  getReferencedPodcastMediaUrls(): Set<string> {
    const urls = new Set<string>();
    const episodes = this.listPodcastEpisodes();
    for (const ep of episodes) {
      const isPublishedOrHistorical =
        ep?.approvals?.publish?.status === 'APPROVED' ||
        ep?.publications?.website?.status === 'PUBLISHED' ||
        ep?.publications?.rssCom?.status === 'MANUAL_RECORDED' ||
        ep?.publications?.rssCom?.status === 'API_PUBLISHED' ||
        (Array.isArray(ep?.revisions) && ep.revisions.length > 0);
      if (!isPublishedOrHistorical) continue;

      if (ep.audioUrl) urls.add(String(ep.audioUrl));
      if (ep.coverImageUrl) urls.add(String(ep.coverImageUrl));
      if (ep.videoAsset?.videoUrl) urls.add(String(ep.videoAsset.videoUrl));
      if (Array.isArray(ep.segments)) {
        for (const seg of ep.segments) {
          if (seg?.audioUrl) urls.add(String(seg.audioUrl));
        }
      }
      if (Array.isArray(ep.revisions)) {
        for (const rev of ep.revisions) {
          if (rev?.audioUrl) urls.add(String(rev.audioUrl));
          if (rev?.coverImageUrl) urls.add(String(rev.coverImageUrl));
          if (rev?.videoAsset?.videoUrl) urls.add(String(rev.videoAsset.videoUrl));
        }
      }
    }
    return urls;
  },

  listPodcastJobs(limit = 100): any[] {
    const rows = db.prepare(`
      SELECT * FROM podcast_jobs ORDER BY created_at DESC LIMIT ?
    `).all(limit) as any[];
    return rows.map((r) => ({
      id: r.id,
      idempotencyKey: r.idempotency_key,
      episodeId: r.episode_id,
      articleId: r.article_id,
      jobType: r.job_type,
      status: r.status,
      priority: r.priority,
      stage: r.stage,
      progress: r.progress,
      attempts: r.attempts,
      maxAttempts: r.max_attempts,
      payload: JSON.parse(r.payload_json || '{}'),
      lastError: r.last_error || undefined,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
      completedAt: r.completed_at || undefined,
    }));
  },

  savePodcastJob(job: any): any {
    const nowIso = new Date().toISOString();
    const record = {
      ...job,
      createdAt: job.createdAt || nowIso,
      updatedAt: job.updatedAt || nowIso,
    };
    db.prepare(`
      INSERT INTO podcast_jobs (
        id, idempotency_key, episode_id, article_id, job_type, status, priority,
        stage, progress, attempts, max_attempts, payload_json, last_error, created_at, updated_at, completed_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(idempotency_key) DO UPDATE SET
        status = excluded.status,
        priority = excluded.priority,
        stage = excluded.stage,
        progress = excluded.progress,
        attempts = excluded.attempts,
        payload_json = excluded.payload_json,
        last_error = excluded.last_error,
        updated_at = excluded.updated_at,
        completed_at = excluded.completed_at
    `).run(
      record.id,
      record.idempotencyKey,
      record.episodeId,
      record.articleId,
      record.jobType,
      record.status || 'PENDING',
      Number(record.priority ?? 5),
      record.stage || 'queued',
      Number(record.progress ?? 0),
      Number(record.attempts ?? 0),
      Number(record.maxAttempts ?? 3),
      JSON.stringify(record.payload || {}),
      record.lastError || null,
      record.createdAt,
      record.updatedAt,
      record.completedAt || null
    );
    return this.getPodcastJobByIdempotencyKey(record.idempotencyKey) || record;
  },

  getPodcastJobByIdempotencyKey(key: string): any | null {
    const r = db.prepare(`SELECT * FROM podcast_jobs WHERE idempotency_key = ? LIMIT 1`).get(key) as any;
    if (!r) return null;
    return {
      id: r.id,
      idempotencyKey: r.idempotency_key,
      episodeId: r.episode_id,
      articleId: r.article_id,
      jobType: r.job_type,
      status: r.status,
      priority: r.priority,
      stage: r.stage,
      progress: r.progress,
      attempts: r.attempts,
      maxAttempts: r.max_attempts,
      payload: JSON.parse(r.payload_json || '{}'),
      lastError: r.last_error || undefined,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
      completedAt: r.completed_at || undefined,
    };
  },

  getPodcastJobById(id: string): any | null {
    const r = db.prepare(`SELECT * FROM podcast_jobs WHERE id = ? LIMIT 1`).get(id) as any;
    if (!r) return null;
    return {
      id: r.id,
      idempotencyKey: r.idempotency_key,
      episodeId: r.episode_id,
      articleId: r.article_id,
      jobType: r.job_type,
      status: r.status,
      priority: r.priority,
      stage: r.stage,
      progress: r.progress,
      attempts: r.attempts,
      maxAttempts: r.max_attempts,
      payload: JSON.parse(r.payload_json || '{}'),
      lastError: r.last_error || undefined,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
      completedAt: r.completed_at || undefined,
    };
  },

  recoverInterruptedPodcastJobs(): number {
    const nowIso = new Date().toISOString();
    const res = db.prepare(`
      UPDATE podcast_jobs
      SET status = 'PENDING',
          stage = 'recovered_after_restart',
          last_error = 'Recovered after server restart',
          updated_at = ?
      WHERE status IN ('PROCESSING', 'WAITING_FOR_PROVIDER')
    `).run(nowIso);
    return Number(res.changes || 0);
  },

  appendPodcastUsageLog(entry: {
    id: string;
    episodeId: string;
    articleId: string;
    provider: string;
    model: string;
    task: string;
    inputUnits: number;
    outputUnits: number;
    estimatedCostUsd: number;
    createdAt?: string;
  }) {
    const createdAt = entry.createdAt || new Date().toISOString();
    db.prepare(`
      INSERT INTO podcast_usage_logs (
        id, episode_id, article_id, provider, model, task, input_units, output_units, estimated_cost_usd, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      entry.id,
      entry.episodeId,
      entry.articleId,
      entry.provider,
      entry.model,
      entry.task,
      Math.max(0, Math.round(entry.inputUnits || 0)),
      Math.max(0, Math.round(entry.outputUnits || 0)),
      Number(entry.estimatedCostUsd || 0),
      createdAt
    );
  },

  listPodcastUsageLogs(limit = 150): any[] {
    const rows = db.prepare(`
      SELECT * FROM podcast_usage_logs ORDER BY created_at DESC LIMIT ?
    `).all(limit) as any[];
    return rows.map((r) => ({
      id: r.id,
      episodeId: r.episode_id,
      articleId: r.article_id,
      provider: r.provider,
      model: r.model,
      task: r.task,
      inputUnits: r.input_units,
      outputUnits: r.output_units,
      estimatedCostUsd: Number(r.estimated_cost_usd || 0),
      isEstimate: true,
      createdAt: r.created_at,
    }));
  },

  getPodcastSpendSummary(episodeId?: string): {
    dailyUsd: number;
    monthlyUsd: number;
    episodeUsd: number;
  } {
    const now = new Date();
    const dayPrefix = now.toISOString().slice(0, 10);
    const monthPrefix = now.toISOString().slice(0, 7);
    const dailyRow = db.prepare(`
      SELECT COALESCE(SUM(estimated_cost_usd), 0) as total
      FROM podcast_usage_logs WHERE substr(created_at, 1, 10) = ?
    `).get(dayPrefix) as { total: number };
    const monthRow = db.prepare(`
      SELECT COALESCE(SUM(estimated_cost_usd), 0) as total
      FROM podcast_usage_logs WHERE substr(created_at, 1, 7) = ?
    `).get(monthPrefix) as { total: number };
    let episodeUsd = 0;
    if (episodeId) {
      const epRow = db.prepare(`
        SELECT COALESCE(SUM(estimated_cost_usd), 0) as total
        FROM podcast_usage_logs WHERE episode_id = ?
      `).get(episodeId) as { total: number };
      episodeUsd = Number(epRow?.total || 0);
    }
    return {
      dailyUsd: Number(dailyRow?.total || 0),
      monthlyUsd: Number(monthRow?.total || 0),
      episodeUsd,
    };
  },

  appendPodcastAuditLog(actor: string, action: string, episodeId: string | null, details: any) {
    const id = `paud_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const createdAt = new Date().toISOString();
    db.prepare(`
      INSERT INTO podcast_audit_logs (id, episode_id, actor, action, details_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(id, episodeId, actor || 'admin', action, JSON.stringify(details || {}), createdAt);
  },

  listPodcastAuditLogs(limit = 150): any[] {
    const rows = db.prepare(`
      SELECT * FROM podcast_audit_logs ORDER BY created_at DESC LIMIT ?
    `).all(limit) as any[];
    return rows.map((r) => ({
      id: r.id,
      episodeId: r.episode_id,
      actor: r.actor,
      action: r.action,
      details: JSON.parse(r.details_json || '{}'),
      createdAt: r.created_at,
    }));
  },

  listStaffUsers(): Array<{
    id: string;
    username: string;
    displayName: string;
    role: string;
    active: boolean;
    createdAt: string;
    updatedAt: string;
    lastLoginAt?: string;
  }> {
    const rows = db.prepare(`
      SELECT id, username, display_name, role, active, created_at, updated_at, last_login_at
      FROM staff_users
      ORDER BY created_at ASC
    `).all() as any[];
    return rows.map((r) => ({
      id: r.id,
      username: r.username,
      displayName: r.display_name,
      role: r.role,
      active: Boolean(r.active),
      createdAt: r.created_at,
      updatedAt: r.updated_at,
      lastLoginAt: r.last_login_at || undefined,
    }));
  },

  getStaffUserByUsername(username: string): {
    id: string;
    username: string;
    displayName: string;
    role: string;
    passwordSalt: string;
    passwordHash: string;
    active: boolean;
    createdAt: string;
    updatedAt: string;
    lastLoginAt?: string;
  } | null {
    const clean = String(username || '').trim().toLowerCase();
    if (!clean) return null;
    const r = db.prepare(`
      SELECT * FROM staff_users WHERE lower(username) = ? LIMIT 1
    `).get(clean) as any;
    if (!r) return null;
    return {
      id: r.id,
      username: r.username,
      displayName: r.display_name,
      role: r.role,
      passwordSalt: r.password_salt,
      passwordHash: r.password_hash,
      active: Boolean(r.active),
      createdAt: r.created_at,
      updatedAt: r.updated_at,
      lastLoginAt: r.last_login_at || undefined,
    };
  },

  getStaffUserById(id: string) {
    const r = db.prepare(`
      SELECT id, username, display_name, role, active, created_at, updated_at, last_login_at
      FROM staff_users WHERE id = ? LIMIT 1
    `).get(id) as any;
    if (!r) return null;
    return {
      id: r.id,
      username: r.username,
      displayName: r.display_name,
      role: r.role,
      active: Boolean(r.active),
      createdAt: r.created_at,
      updatedAt: r.updated_at,
      lastLoginAt: r.last_login_at || undefined,
    };
  },

  createStaffUser(entry: {
    id: string;
    username: string;
    displayName: string;
    role: string;
    passwordSalt: string;
    passwordHash: string;
    active?: boolean;
  }) {
    const nowIso = new Date().toISOString();
    const cleanUser = entry.username.trim().toLowerCase();
    db.prepare(`
      INSERT INTO staff_users (
        id, username, display_name, role, password_salt, password_hash, active, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      entry.id,
      cleanUser,
      entry.displayName.trim(),
      entry.role,
      entry.passwordSalt,
      entry.passwordHash,
      entry.active === false ? 0 : 1,
      nowIso,
      nowIso
    );
    return this.getStaffUserById(entry.id);
  },

  updateStaffUser(
    id: string,
    patch: Partial<{
      displayName: string;
      role: string;
      active: boolean;
      passwordSalt: string;
      passwordHash: string;
    }>
  ) {
    const existing = db.prepare(`SELECT * FROM staff_users WHERE id = ? LIMIT 1`).get(id) as any;
    if (!existing) return null;
    const nowIso = new Date().toISOString();
    db.prepare(`
      UPDATE staff_users
      SET display_name = ?,
          role = ?,
          active = ?,
          password_salt = ?,
          password_hash = ?,
          updated_at = ?
      WHERE id = ?
    `).run(
      typeof patch.displayName === 'string' ? patch.displayName.trim() : existing.display_name,
      typeof patch.role === 'string' ? patch.role : existing.role,
      typeof patch.active === 'boolean' ? (patch.active ? 1 : 0) : existing.active,
      typeof patch.passwordSalt === 'string' ? patch.passwordSalt : existing.password_salt,
      typeof patch.passwordHash === 'string' ? patch.passwordHash : existing.password_hash,
      nowIso,
      id
    );
    return this.getStaffUserById(id);
  },

  touchStaffLastLogin(username: string) {
    const nowIso = new Date().toISOString();
    db.prepare(`UPDATE staff_users SET last_login_at = ? WHERE lower(username) = ?`).run(
      nowIso,
      String(username || '').trim().toLowerCase()
    );
  },

  deleteStaffUser(id: string): boolean {
    const existing = this.getStaffUserById(id);
    const res = db.prepare(`DELETE FROM staff_users WHERE id = ?`).run(id);
    if (existing && Number(res.changes || 0) > 0) {
      db.prepare(`DELETE FROM rbac_permission_overrides WHERE target_type = 'USER' AND target_id = ?`).run(
        existing.username.toLowerCase()
      );
    }
    return Number(res.changes || 0) > 0;
  },

  // Dynamic Custom Roles & Bidirectional Section-Level RBAC Overrides
  listCustomRoles(): Array<{
    id: string;
    label: string;
    desc: string;
    isBuiltin: false;
    createdBy: string;
    createdAt: string;
    updatedAt: string;
  }> {
    const rows = db
      .prepare(`SELECT id, label, description, created_by, created_at, updated_at FROM rbac_roles ORDER BY created_at ASC`)
      .all() as any[];
    return rows.map((r) => ({
      id: r.id,
      label: r.label,
      desc: r.description || "",
      isBuiltin: false as const,
      createdBy: r.created_by,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }));
  },

  getCustomRole(id: string) {
    const clean = String(id || "").trim().toUpperCase();
    if (!clean) return null;
    const r = db
      .prepare(`SELECT id, label, description, created_by, created_at, updated_at FROM rbac_roles WHERE id = ? LIMIT 1`)
      .get(clean) as any;
    if (!r) return null;
    return {
      id: r.id,
      label: r.label,
      desc: r.description || "",
      isBuiltin: false as const,
      createdBy: r.created_by,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    };
  },

  createCustomRole(entry: { id: string; label: string; desc?: string; createdBy: string }) {
    const nowIso = new Date().toISOString();
    const id = entry.id.trim().toUpperCase();
    db.prepare(`
      INSERT INTO rbac_roles (id, label, description, created_by, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(id, entry.label.trim(), String(entry.desc || "").trim(), entry.createdBy, nowIso, nowIso);
    return this.getCustomRole(id);
  },

  updateCustomRole(id: string, patch: { label?: string; desc?: string }) {
    const existing = this.getCustomRole(id);
    if (!existing) return null;
    const nowIso = new Date().toISOString();
    db.prepare(`
      UPDATE rbac_roles
      SET label = ?, description = ?, updated_at = ?
      WHERE id = ?
    `).run(
      typeof patch.label === "string" && patch.label.trim() ? patch.label.trim() : existing.label,
      typeof patch.desc === "string" ? patch.desc.trim() : existing.desc,
      nowIso,
      existing.id
    );
    return this.getCustomRole(existing.id);
  },

  deleteCustomRole(id: string, reassignToRole: string = "AUTHOR"): { deleted: boolean; reassignedUsers: number } {
    const clean = String(id || "").trim().toUpperCase();
    const targetRole = String(reassignToRole || "AUTHOR").trim().toUpperCase();
    let reassignedUsers = 0;
    let deleted = false;
    db.exec("BEGIN IMMEDIATE");
    try {
      const upd = db
        .prepare(`UPDATE staff_users SET role = ?, updated_at = ? WHERE upper(role) = ?`)
        .run(targetRole, new Date().toISOString(), clean);
      reassignedUsers = Number(upd.changes || 0);
      db.prepare(`DELETE FROM rbac_permission_overrides WHERE target_type = 'ROLE' AND target_id = ?`).run(clean);
      const del = db.prepare(`DELETE FROM rbac_roles WHERE id = ?`).run(clean);
      deleted = Number(del.changes || 0) > 0;
      db.exec("COMMIT");
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    }
    return { deleted, reassignedUsers };
  },

  listPermissionOverrides(filter?: { targetType?: "ROLE" | "USER"; targetId?: string; permissionKey?: string }) {
    let sql = `SELECT * FROM rbac_permission_overrides WHERE 1=1`;
    const params: any[] = [];
    if (filter?.targetType) {
      sql += ` AND target_type = ?`;
      params.push(filter.targetType);
    }
    if (filter?.targetId) {
      sql += ` AND target_id = ?`;
      params.push(
        filter.targetType === "USER" ? filter.targetId.trim().toLowerCase() : filter.targetId.trim().toUpperCase()
      );
    }
    if (filter?.permissionKey) {
      sql += ` AND permission_key = ?`;
      params.push(filter.permissionKey.trim());
    }
    sql += ` ORDER BY updated_at DESC`;
    const rows = db.prepare(sql).all(...params) as any[];
    return rows.map((r) => {
      let actions: AccessActionType[] = [];
      try {
        actions = normalizeAccessActions(JSON.parse(r.actions_json), normalizeAccessLevel(r.access_level));
      } catch {
        actions = actionsForLevel(normalizeAccessLevel(r.access_level));
      }
      const level = normalizeAccessLevel(r.access_level);
      const isExpired = Boolean(r.expires_at && Date.parse(r.expires_at) <= Date.now());
      return {
        id: r.id,
        targetType: r.target_type as "ROLE" | "USER",
        targetId: r.target_id as string,
        permissionKey: r.permission_key as string,
        level,
        actions,
        expiresAt: r.expires_at || undefined,
        isExpired,
        updatedBy: r.updated_by as string,
        updatedAt: r.updated_at as string,
      };
    });
  },

  upsertPermissionOverrideInternal(input: {
    targetType: "ROLE" | "USER";
    targetId: string;
    permissionKey: string;
    mode: "SET" | "INHERIT";
    level?: AccessLevel;
    actions?: AccessActionType[];
    expiresAt?: string | null;
    updatedBy: string;
  }) {
    const cleanTargetId =
      input.targetType === "USER" ? input.targetId.trim().toLowerCase() : input.targetId.trim().toUpperCase();
    const rowId = `${input.targetType}:${cleanTargetId}:${input.permissionKey}`;
    if (input.mode === "INHERIT") {
      db.prepare(`DELETE FROM rbac_permission_overrides WHERE target_type = ? AND target_id = ? AND permission_key = ?`).run(
        input.targetType,
        cleanTargetId,
        input.permissionKey
      );
      return;
    }
    const rawActions = Array.isArray(input.actions)
      ? normalizeAccessActions(input.actions)
      : actionsForLevel(normalizeAccessLevel(input.level));
    const effectiveLevel =
      input.level && !Array.isArray(input.actions)
        ? normalizeAccessLevel(input.level)
        : inferLevelFromActions(rawActions);
    const effectiveActions = Array.isArray(input.actions) ? rawActions : actionsForLevel(effectiveLevel);
    const nowIso = new Date().toISOString();
    const expIso =
      input.expiresAt && Number.isFinite(Date.parse(input.expiresAt))
        ? new Date(input.expiresAt).toISOString()
        : null;

    db.prepare(`
      INSERT INTO rbac_permission_overrides (
        id, target_type, target_id, permission_key, access_level, actions_json, expires_at, updated_by, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(target_type, target_id, permission_key) DO UPDATE SET
        access_level = excluded.access_level,
        actions_json = excluded.actions_json,
        expires_at = excluded.expires_at,
        updated_by = excluded.updated_by,
        updated_at = excluded.updated_at
    `).run(
      rowId,
      input.targetType,
      cleanTargetId,
      input.permissionKey,
      effectiveLevel,
      JSON.stringify(effectiveActions),
      expIso,
      input.updatedBy,
      nowIso
    );
  },

  setTargetPermissionsBatch(input: {
    targetType: "ROLE" | "USER";
    targetId: string;
    grants: Array<{
      permissionKey: string;
      mode: "SET" | "INHERIT";
      level?: AccessLevel;
      actions?: AccessActionType[];
      expiresAt?: string | null;
    }>;
    updatedBy: string;
  }) {
    db.exec("BEGIN IMMEDIATE");
    try {
      for (const g of input.grants) {
        this.upsertPermissionOverrideInternal({
          targetType: input.targetType,
          targetId: input.targetId,
          permissionKey: g.permissionKey,
          mode: g.mode,
          level: g.level,
          actions: g.actions,
          expiresAt: g.expiresAt,
          updatedBy: input.updatedBy,
        });
      }
      db.exec("COMMIT");
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    }
  },

  setSectionAssignmentsBatch(input: {
    permissionKey: string;
    roleGrants: Array<{
      roleId: string;
      mode: "SET" | "INHERIT";
      level?: AccessLevel;
      actions?: AccessActionType[];
      expiresAt?: string | null;
    }>;
    userGrants: Array<{
      username: string;
      mode: "SET" | "INHERIT";
      level?: AccessLevel;
      actions?: AccessActionType[];
      expiresAt?: string | null;
    }>;
    updatedBy: string;
  }) {
    db.exec("BEGIN IMMEDIATE");
    try {
      for (const rg of input.roleGrants) {
        this.upsertPermissionOverrideInternal({
          targetType: "ROLE",
          targetId: rg.roleId,
          permissionKey: input.permissionKey,
          mode: rg.mode,
          level: rg.level,
          actions: rg.actions,
          expiresAt: rg.expiresAt,
          updatedBy: input.updatedBy,
        });
      }
      for (const ug of input.userGrants) {
        this.upsertPermissionOverrideInternal({
          targetType: "USER",
          targetId: ug.username,
          permissionKey: input.permissionKey,
          mode: ug.mode,
          level: ug.level,
          actions: ug.actions,
          expiresAt: ug.expiresAt,
          updatedBy: input.updatedBy,
        });
      }
      db.exec("COMMIT");
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    }
  },

  claimNextPendingPodcastJob(): any | null {
    const nowIso = new Date().toISOString();
    const row = db.prepare(`
      SELECT * FROM podcast_jobs
      WHERE status = 'PENDING'
      ORDER BY priority ASC, created_at ASC
      LIMIT 1
    `).get() as any;
    if (!row) return null;
    const res = db.prepare(`
      UPDATE podcast_jobs
      SET status = 'PROCESSING',
          attempts = attempts + 1,
          updated_at = ?
      WHERE id = ? AND status = 'PENDING'
    `).run(nowIso, row.id);
    if (Number(res.changes || 0) === 0) return null;
    return this.getPodcastJobById(row.id);
  },

  // ============================================================================
  // Hybrid Operations Helpers (Orders, Payment Txs, Notifications, Refunds, Logs)
  // ============================================================================

  getOrderByIdOrNumber(idOrNumber: string): any | null {
    const clean = String(idOrNumber || "").trim();
    if (!clean) return null;
    const row = db
      .prepare("SELECT status, stock_released, financial_settled, data FROM orders WHERE id = ? OR orderNumber = ? LIMIT 1")
      .get(clean, clean) as { status: string; stock_released: number; financial_settled: number; data: string } | undefined;
    if (!row || !row.data) return null;
    const parsed = CryptoVault.decryptJson<any>(row.data);
    if (!parsed) return null;
    return {
      ...parsed,
      status: row.status || parsed.status,
      stockReleased: Boolean(row.stock_released),
      financialSettled: Boolean(row.financial_settled),
    };
  },

  updateOrderDataAtomic(
    idOrNumber: string,
    updater: (current: any) => { order: any; status?: string; releaseStock?: boolean }
  ): any | null {
    const clean = String(idOrNumber || "").trim();
    if (!clean) return null;
    db.exec("BEGIN IMMEDIATE;");
    try {
      const row = db
        .prepare("SELECT id, status, stock_released, financial_settled, totalAmount, data FROM orders WHERE id = ? OR orderNumber = ? LIMIT 1")
        .get(clean, clean) as { id: string; status: string; stock_released: number; financial_settled: number; totalAmount: number; data: string } | undefined;
      if (!row || !row.data) {
        db.exec("ROLLBACK;");
        return null;
      }
      const current = CryptoVault.decryptJson<any>(row.data);
      if (!current) {
        db.exec("ROLLBACK;");
        return null;
      }
      const hydrated = { ...current, status: row.status || current.status };
      const outcome = updater(hydrated);
      const nextStatus = outcome.status || outcome.order.status || row.status;
      if (outcome.releaseStock && nextStatus === "CANCELLED") {
        const successfulPayment = db.prepare(
          "SELECT id FROM payment_transactions WHERE order_id = ? AND status = 'SUCCESS' LIMIT 1"
        ).get(row.id);
        if (successfulPayment) {
          const err = new Error("سفارشی که پرداخت موفق دارد از مسیر لغو مستقیم قابل لغو نیست؛ ابتدا بازپرداخت را اجرا کنید.");
          (err as any).statusCode = 409;
          (err as any).code = "PAID_ORDER_REQUIRES_REFUND";
          throw err;
        }
      }
      outcome.order.status = nextStatus;

      if (outcome.releaseStock && Number(row.stock_released || 0) === 0) {
        paymentStateMachine.restockOrderItems(db, row.id, row.data);
        db.prepare("UPDATE orders SET stock_released = 1 WHERE id = ?").run(row.id);
        if (row.status === "PENDING_PAYMENT" || row.status === "HIGH_RISK_HOLD") {
          const sumRow = db.prepare("SELECT value FROM kv_store WHERE key = 'financial_summary'").get() as
            | { value: string }
            | undefined;
          if (sumRow) {
            const summary = { ...INITIAL_FINANCIAL_SUMMARY, ...JSON.parse(sumRow.value) };
            summary.pendingOrdersCount = Math.max(0, Number(summary.pendingOrdersCount || 0) - 1);
            db.prepare("UPDATE kv_store SET value = ? WHERE key = 'financial_summary'").run(JSON.stringify(summary));
          }
        }
      }

      if (outcome.releaseStock && (row.status === "PENDING_PAYMENT" || row.status === "HIGH_RISK_HOLD")) {
        const now = new Date().toISOString();
        db.prepare(`
          UPDATE payment_transactions
          SET status = 'FAILED', error_message = COALESCE(error_message, ?), updated_at = ?
          WHERE order_id = ? AND status = 'INITIATED'
        `).run("Order cancelled by an authorized operator", now, row.id);
        settleWalletReservationInTransaction(db, row.id, "RELEASE");
        settleCouponReservationInTransaction(db, row.id, "RELEASED");
      }

      const encrypted = CryptoVault.encryptJson(outcome.order);
      db.prepare("UPDATE orders SET status = ?, data = ? WHERE id = ?").run(nextStatus, encrypted, row.id);
      db.exec("COMMIT;");
      return outcome.order;
    } catch (err) {
      try {
        db.exec("ROLLBACK;");
      } catch {
        // ignore
      }
      throw err;
    }
  },

  getPaymentTransactionsByOrder(idOrNumber: string): any[] {
    const clean = String(idOrNumber || "").trim();
    if (!clean) return [];
    const orderRow = db
      .prepare("SELECT id FROM orders WHERE id = ? OR orderNumber = ? LIMIT 1")
      .get(clean, clean) as { id: string } | undefined;
    const targetId = orderRow?.id || clean;
    return db
      .prepare("SELECT * FROM payment_transactions WHERE order_id = ? ORDER BY created_at DESC")
      .all(targetId) as any[];
  },

  recordAdminOperation(entry: {
    operationType: string;
    mode?: "AUTOMATIC" | "MANUAL" | "FALLBACK";
    targetType: string;
    targetId: string;
    actor: string;
    actorRole: string;
    reason?: string;
    details?: Record<string, any>;
  }) {
    const id = `aop_${Date.now()}_${crypto.randomUUID().slice(0, 6)}`;
    const createdAt = new Date().toISOString();
    db.prepare(`
      INSERT INTO admin_operation_logs (
        id, operation_type, mode, target_type, target_id, actor, actor_role, reason, details_json, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      entry.operationType,
      entry.mode || "MANUAL",
      entry.targetType,
      entry.targetId,
      entry.actor || "admin",
      entry.actorRole || "SUPER_ADMIN",
      entry.reason || "",
      JSON.stringify(entry.details || {}),
      createdAt
    );
    return {
      id,
      operationType: entry.operationType,
      mode: entry.mode || "MANUAL",
      targetType: entry.targetType,
      targetId: entry.targetId,
      actor: entry.actor || "admin",
      actorRole: entry.actorRole || "SUPER_ADMIN",
      reason: entry.reason || "",
      details: entry.details || {},
      createdAt,
    };
  },

  listAdminOperations(limit = 100): any[] {
    const rows = db
      .prepare("SELECT * FROM admin_operation_logs ORDER BY created_at DESC LIMIT ?")
      .all(Math.min(500, Math.max(1, limit))) as any[];
    return rows.map((r) => ({
      id: r.id,
      operationType: r.operation_type,
      mode: r.mode,
      targetType: r.target_type,
      targetId: r.target_id,
      actor: r.actor,
      actorRole: r.actor_role,
      reason: r.reason,
      details: JSON.parse(r.details_json || "{}"),
      createdAt: r.created_at,
    }));
  },

  mapNotificationRow(r: any, includeDecryptedPhone: boolean = false) {
    return {
      id: r.id,
      dedupeKey: r.dedupe_key,
      orderId: r.order_id,
      orderNumber: r.order_number,
      eventType: r.event_type,
      channel: r.channel,
      mode: r.mode,
      recipientMasked: r.recipient_masked,
      ...(includeDecryptedPhone && r.recipient_phone_enc
        ? { recipientPhone: CryptoVault.decryptString(r.recipient_phone_enc) }
        : {}),
      messageText: r.message_text,
      status: r.status,
      provider: r.provider || undefined,
      providerMessageId: r.provider_message_id || undefined,
      errorMessage: r.error_message || undefined,
      attemptCount: Number(r.attempt_count || 0),
      sentBy: r.sent_by || undefined,
      manualNote: r.manual_note || undefined,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
      sentAt: r.sent_at || undefined,
    };
  },

  upsertOrderNotification(entry: {
    id?: string;
    dedupeKey: string;
    orderId: string;
    orderNumber: string;
    eventType: string;
    channel?: string;
    mode?: "AUTOMATIC" | "MANUAL";
    recipientPhone?: string;
    messageText: string;
    status: string;
    provider?: string;
    providerMessageId?: string;
    errorMessage?: string | null;
    attemptCount?: number;
    sentBy?: string;
    manualNote?: string;
    sentAt?: string | null;
  }) {
    const nowIso = new Date().toISOString();
    const id = entry.id || `ntf_${Date.now()}_${crypto.randomUUID().slice(0, 6)}`;
    const cleanPhone = String(entry.recipientPhone || "").trim();
    const phoneEnc = cleanPhone ? CryptoVault.encryptString(cleanPhone) : "";
    const phoneMasked = cleanPhone ? CryptoVault.maskPhone(cleanPhone) : "ثبت نشده";

    db.prepare(`
      INSERT INTO order_notifications (
        id, dedupe_key, order_id, order_number, event_type, channel, mode,
        recipient_phone_enc, recipient_masked, message_text, status,
        provider, provider_message_id, error_message, attempt_count,
        sent_by, manual_note, created_at, updated_at, sent_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(dedupe_key) DO UPDATE SET
        channel = excluded.channel,
        mode = excluded.mode,
        recipient_phone_enc = CASE WHEN excluded.recipient_phone_enc != '' THEN excluded.recipient_phone_enc ELSE order_notifications.recipient_phone_enc END,
        recipient_masked = CASE WHEN excluded.recipient_masked != 'ثبت نشده' THEN excluded.recipient_masked ELSE order_notifications.recipient_masked END,
        message_text = excluded.message_text,
        status = excluded.status,
        provider = excluded.provider,
        provider_message_id = excluded.provider_message_id,
        error_message = excluded.error_message,
        attempt_count = excluded.attempt_count,
        sent_by = excluded.sent_by,
        manual_note = excluded.manual_note,
        updated_at = excluded.updated_at,
        sent_at = COALESCE(excluded.sent_at, order_notifications.sent_at)
    `).run(
      id,
      entry.dedupeKey,
      entry.orderId,
      entry.orderNumber,
      entry.eventType,
      entry.channel || "SMS",
      entry.mode || "AUTOMATIC",
      phoneEnc,
      phoneMasked,
      entry.messageText,
      entry.status,
      entry.provider || null,
      entry.providerMessageId || null,
      entry.errorMessage ?? null,
      Math.max(0, Number(entry.attemptCount || 0)),
      entry.sentBy || null,
      entry.manualNote || null,
      nowIso,
      nowIso,
      entry.sentAt ?? null
    );
    const saved = db.prepare("SELECT * FROM order_notifications WHERE dedupe_key = ? LIMIT 1").get(entry.dedupeKey) as any;
    return saved ? this.mapNotificationRow(saved, true) : null;
  },

  getOrderNotificationById(id: string, includeDecryptedPhone: boolean = true) {
    const row = db.prepare("SELECT * FROM order_notifications WHERE id = ? LIMIT 1").get(id) as any;
    return row ? this.mapNotificationRow(row, includeDecryptedPhone) : null;
  },

  getOrderNotificationByDedupeKey(dedupeKey: string) {
    const row = db.prepare("SELECT * FROM order_notifications WHERE dedupe_key = ? LIMIT 1").get(dedupeKey) as any;
    return row ? this.mapNotificationRow(row, true) : null;
  },

  listOrderNotifications(opts?: { orderId?: string; limit?: number; includePhone?: boolean }): any[] {
    const limit = Math.min(300, Math.max(1, opts?.limit || 120));
    const includePhone = opts?.includePhone !== false;
    const rows = opts?.orderId
      ? (db
          .prepare("SELECT * FROM order_notifications WHERE order_id = ? OR order_number = ? ORDER BY created_at DESC LIMIT ?")
          .all(opts.orderId, opts.orderId, limit) as any[])
      : (db.prepare("SELECT * FROM order_notifications ORDER BY created_at DESC LIMIT ?").all(limit) as any[]);
    return rows.map((r) => this.mapNotificationRow(r, includePhone));
  },

  createRefundRequest(entry: {
    id?: string;
    orderId: string;
    orderNumber: string;
    requestedAmount: number;
    reason: string;
    customerNote?: string;
    cardOrIbanMasked?: string;
    requestedByType: "CUSTOMER" | "ADMIN";
    requestedByActor: string;
    status?: string;
  }) {
    const nowIso = new Date().toISOString();
    const id = entry.id || `refreq_${Date.now()}_${crypto.randomUUID().slice(0, 6)}`;
    db.prepare(`
      INSERT INTO refund_requests (
        id, order_id, order_number, requested_amount, reason, customer_note,
        card_or_iban_masked, requested_by_type, requested_by_actor, status,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      entry.orderId,
      entry.orderNumber,
      Math.max(1, Math.round(entry.requestedAmount)),
      entry.reason,
      entry.customerNote || "",
      entry.cardOrIbanMasked || "",
      entry.requestedByType,
      entry.requestedByActor,
      entry.status || "REQUESTED",
      nowIso,
      nowIso
    );
    return this.getRefundRequestById(id);
  },

  mapRefundRow(r: any) {
    return {
      id: r.id,
      orderId: r.order_id,
      orderNumber: r.order_number,
      requestedAmount: Number(r.requested_amount || 0),
      reason: r.reason,
      customerNote: r.customer_note || undefined,
      cardOrIbanMasked: r.card_or_iban_masked || undefined,
      requestedByType: r.requested_by_type,
      requestedByActor: r.requested_by_actor,
      status: r.status,
      reviewedBy: r.reviewed_by || undefined,
      reviewedAt: r.reviewed_at || undefined,
      reviewNote: r.review_note || undefined,
      executedBy: r.executed_by || undefined,
      executedAt: r.executed_at || undefined,
      executionMode: r.execution_mode || undefined,
      paymentReference: r.payment_reference || undefined,
      evidence: r.evidence || undefined,
      refundTxId: r.refund_tx_id || undefined,
      verifiedBy: r.verified_by || undefined,
      verifiedAt: r.verified_at || undefined,
      verificationNote: r.verification_note || undefined,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    };
  },

  getRefundRequestById(id: string) {
    const row = db.prepare("SELECT * FROM refund_requests WHERE id = ? LIMIT 1").get(id) as any;
    return row ? this.mapRefundRow(row) : null;
  },

  listRefundRequests(orderIdOrNumber?: string, limit = 150) {
    const clean = String(orderIdOrNumber || "").trim();
    const rows = clean
      ? (db
          .prepare("SELECT * FROM refund_requests WHERE order_id = ? OR order_number = ? ORDER BY created_at DESC LIMIT ?")
          .all(clean, clean, limit) as any[])
      : (db.prepare("SELECT * FROM refund_requests ORDER BY created_at DESC LIMIT ?").all(limit) as any[]);
    return rows.map((r) => this.mapRefundRow(r));
  },

  updateRefundRequest(
    id: string,
    patch: Partial<{
      status: string;
      reviewedBy: string;
      reviewedAt: string;
      reviewNote: string;
      executedBy: string;
      executedAt: string;
      executionMode: string;
      paymentReference: string;
      evidence: string;
      refundTxId: string;
      verifiedBy: string;
      verifiedAt: string;
      verificationNote: string;
    }>
  ) {
    const existing = db.prepare("SELECT * FROM refund_requests WHERE id = ? LIMIT 1").get(id) as any;
    if (!existing) return null;
    const nowIso = new Date().toISOString();
    db.prepare(`
      UPDATE refund_requests
      SET status = ?,
          reviewed_by = ?,
          reviewed_at = ?,
          review_note = ?,
          executed_by = ?,
          executed_at = ?,
          execution_mode = ?,
          payment_reference = ?,
          evidence = ?,
          refund_tx_id = ?,
          verified_by = ?,
          verified_at = ?,
          verification_note = ?,
          updated_at = ?
      WHERE id = ?
    `).run(
      patch.status ?? existing.status,
      patch.reviewedBy ?? existing.reviewed_by,
      patch.reviewedAt ?? existing.reviewed_at,
      patch.reviewNote ?? existing.review_note,
      patch.executedBy ?? existing.executed_by,
      patch.executedAt ?? existing.executed_at,
      patch.executionMode ?? existing.execution_mode,
      patch.paymentReference ?? existing.payment_reference,
      patch.evidence ?? existing.evidence,
      patch.refundTxId ?? existing.refund_tx_id,
      patch.verifiedBy ?? existing.verified_by,
      patch.verifiedAt ?? existing.verified_at,
      patch.verificationNote ?? existing.verification_note,
      nowIso,
      id
    );
    return this.getRefundRequestById(id);
  },

  recordSupplierConfirmation(entry: {
    orderId?: string | null;
    orderNumber?: string | null;
    productId: string;
    offerId?: string | null;
    supplierId?: string | null;
    supplierName?: string | null;
    confirmedPrice: number;
    availableQuantity: number;
    status: string;
    source: string;
    confirmationMethod: string;
    note?: string;
    verifiedBy: string;
    verifiedByRole?: string;
    ttlHours?: number;
  }) {
    const id = `supconf_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`;
    const nowIso = new Date().toISOString();
    const ttlHours = Number.isFinite(entry.ttlHours) ? Math.max(1, Number(entry.ttlHours)) : 24;
    const expiresAt = new Date(Date.now() + ttlHours * 3600 * 1000).toISOString();
    const verifiedByRole = String(entry.verifiedByRole || "").trim();
    const approvedByType =
      entry.source === "MANAGER"
        ? "MANAGER"
        : entry.source === "API"
        ? "SUPPLIER_API"
        : "SUPPLIER_MANUAL";
    db.prepare(`
      INSERT INTO supplier_confirmations (
        id, order_id, order_number, product_id, offer_id, supplier_id, supplier_name,
        confirmed_price, available_quantity, status, source, confirmation_method,
        note, verified_by, verified_by_role, verified_at, expires_at, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      entry.orderId || null,
      entry.orderNumber || null,
      entry.productId,
      entry.offerId || null,
      entry.supplierId || null,
      entry.supplierName || null,
      Math.max(0, Math.round(entry.confirmedPrice)),
      Math.max(0, Math.round(entry.availableQuantity)),
      entry.status,
      entry.source,
      entry.confirmationMethod,
      entry.note || "",
      entry.verifiedBy,
      verifiedByRole,
      nowIso,
      expiresAt,
      nowIso
    );
    return {
      id,
      orderId: entry.orderId || undefined,
      orderNumber: entry.orderNumber || undefined,
      productId: entry.productId,
      offerId: entry.offerId || undefined,
      supplierId: entry.supplierId || undefined,
      supplierName: entry.supplierName || undefined,
      confirmedPrice: Math.max(0, Math.round(entry.confirmedPrice)),
      availableQuantity: Math.max(0, Math.round(entry.availableQuantity)),
      status: entry.status,
      source: entry.source,
      approvedByType,
      confirmationMethod: entry.confirmationMethod,
      note: entry.note || "",
      verifiedBy: entry.verifiedBy,
      verifiedByRole: verifiedByRole || undefined,
      verifiedAt: nowIso,
      expiresAt,
      isStale: false,
    };
  },

  listSupplierConfirmations(filter?: { orderId?: string; productId?: string; limit?: number }) {
    const limit = Math.min(200, Math.max(1, filter?.limit || 100));
    let rows: any[] = [];
    if (filter?.orderId) {
      rows = db
        .prepare("SELECT * FROM supplier_confirmations WHERE order_id = ? OR order_number = ? ORDER BY verified_at DESC, rowid DESC LIMIT ?")
        .all(filter.orderId, filter.orderId, limit) as any[];
    } else if (filter?.productId) {
      rows = db
        .prepare("SELECT * FROM supplier_confirmations WHERE product_id = ? ORDER BY verified_at DESC, rowid DESC LIMIT ?")
        .all(filter.productId, limit) as any[];
    } else {
      rows = db
        .prepare("SELECT * FROM supplier_confirmations ORDER BY verified_at DESC, rowid DESC LIMIT ?")
        .all(limit) as any[];
    }
    const nowMs = Date.now();
    return rows.map((r) => {
      const expMs = r.expires_at ? new Date(r.expires_at).getTime() : 0;
      const isExpired = expMs > 0 && nowMs > expMs;
      const approvedByType =
        r.source === "MANAGER"
          ? "MANAGER"
          : r.source === "API"
          ? "SUPPLIER_API"
          : "SUPPLIER_MANUAL";
      return {
        id: r.id,
        orderId: r.order_id || undefined,
        orderNumber: r.order_number || undefined,
        productId: r.product_id,
        offerId: r.offer_id || undefined,
        supplierId: r.supplier_id || undefined,
        supplierName: r.supplier_name || undefined,
        confirmedPrice: Number(r.confirmed_price || 0),
        availableQuantity: Number(r.available_quantity || 0),
        status: r.status,
        source: r.source,
        approvedByType,
        confirmationMethod: r.confirmation_method || "",
        note: r.note || "",
        verifiedBy: r.verified_by,
        verifiedByRole: r.verified_by_role || undefined,
        verifiedAt: r.verified_at,
        expiresAt: r.expires_at || undefined,
        isStale: r.source === "SEED" || isExpired,
      };
    });
  },

  validateOrderSupplierConfirmations(order: any): {
    ok: boolean;
    failures: Array<{ productId: string; title: string; offerId?: string; reasonFa: string; code: string }>;
    verifiedItems: Array<{
      productId: string;
      offerId?: string;
      confirmationId: string;
      confirmedPrice: number;
      availableQuantity: number;
      status: string;
      source: string;
      approvedByType: "MANAGER" | "SUPPLIER_MANUAL" | "SUPPLIER_API";
      verifiedBy: string;
      verifiedByRole?: string;
      verifiedAt: string;
      note?: string;
    }>;
  } {
    const failures: Array<{ productId: string; title: string; offerId?: string; reasonFa: string; code: string }> = [];
    const verifiedItems: Array<{
      productId: string;
      offerId?: string;
      confirmationId: string;
      confirmedPrice: number;
      availableQuantity: number;
      status: string;
      source: string;
      approvedByType: "MANAGER" | "SUPPLIER_MANUAL" | "SUPPLIER_API";
      verifiedBy: string;
      verifiedByRole?: string;
      verifiedAt: string;
      note?: string;
    }> = [];

    if (!order || !Array.isArray(order.items) || order.items.length === 0) {
      failures.push({
        productId: "ORDER_ITEMS",
        title: "اقلام سفارش",
        reasonFa: "هیچ قلم کالایی برای این سفارش ثبت نشده است.",
        code: "ORDER_ITEMS_MISSING",
      });
      return { ok: false, failures, verifiedItems };
    }

    const confirmations = this.listSupplierConfirmations({ orderId: order.id, limit: 200 });
    const products = this.getProducts();
    const nowMs = Date.now();

    for (const item of order.items) {
      const prod = products.find((p) => p.id === item.id || (item.sku && p.sku === item.sku));
      const productId = String(prod?.id || item.id || "").trim();
      const title = String(item.title || prod?.title || productId || "نامشخص");
      const expectedOfferId = String(
        item.offerId || prod?.selectedOfferId || prod?.supplierOffers?.[0]?.id || ""
      ).trim() || undefined;
      const orderedQty = Math.max(1, Math.trunc(Number(item.quantity || 1)));

      const matching = confirmations.find((c) => {
        if (c.orderId !== order.id) return false;
        if (c.productId !== productId) return false;
        if (expectedOfferId && c.offerId !== expectedOfferId) return false;
        return true;
      });

      if (!matching) {
        failures.push({
          productId,
          title,
          offerId: expectedOfferId,
          code: "SUPPLIER_CONFIRMATION_MISSING",
          reasonFa: "تأییدیه معتبر تأمین‌کننده یا تأیید مستقیم مدیر برای این کالا و آفر انتخابی ثبت نشده است.",
        });
        continue;
      }

      if (matching.source === "SEED" || matching.status === "SEED") {
        failures.push({
          productId,
          title,
          offerId: expectedOfferId,
          code: "SEED_CONFIRMATION_FORBIDDEN",
          reasonFa: "تأییدیه ثبت‌شده از نوع داده اولیه (SEED) است و تأیید واقعی محسوب نمی‌شود.",
        });
        continue;
      }

      if (matching.status === "UNAVAILABLE") {
        failures.push({
          productId,
          title,
          offerId: expectedOfferId,
          code: "SUPPLIER_UNAVAILABLE",
          reasonFa: "موجودی این کالا نزد تأمین‌کننده ناموجود اعلام شده است.",
        });
        continue;
      }

      const validManual = matching.status === "MANUAL_CONFIRMED" && matching.source === "MANUAL";
      const validApi = matching.status === "API_CONFIRMED" && matching.source === "API";
      const validManager = matching.status === "MANAGER_APPROVED" && matching.source === "MANAGER";
      if (!validManual && !validApi && !validManager) {
        failures.push({
          productId,
          title,
          offerId: expectedOfferId,
          code: "INVALID_SUPPLIER_STATUS",
          reasonFa: `وضعیت تأیید (${matching.status}/${matching.source}) معتبر نیست.`,
        });
        continue;
      }

      const expMs = matching.expiresAt ? Date.parse(matching.expiresAt) : NaN;
      if (matching.isStale || !Number.isFinite(expMs) || expMs <= nowMs) {
        failures.push({
          productId,
          title,
          offerId: expectedOfferId,
          code: "SUPPLIER_CONFIRMATION_EXPIRED",
          reasonFa: "تأییدیه ثبت‌شده منقضی شده است و باید مجدداً توسط مدیر یا تأمین‌کننده تأیید شود.",
        });
        continue;
      }

      if (!Number.isFinite(matching.availableQuantity) || matching.availableQuantity < orderedQty) {
        failures.push({
          productId,
          title,
          offerId: expectedOfferId,
          code: "INSUFFICIENT_CONFIRMED_STOCK",
          reasonFa: `موجودی تاییدشده (${matching.availableQuantity} عدد) برای تعداد سفارش (${orderedQty} عدد) کافی نیست.`,
        });
        continue;
      }

      if (!Number.isFinite(matching.confirmedPrice) || matching.confirmedPrice <= 0) {
        failures.push({
          productId,
          title,
          offerId: expectedOfferId,
          code: "INVALID_CONFIRMED_PRICE",
          reasonFa: "قیمت خرید تاییدشده معتبر نیست.",
        });
        continue;
      }

      const approvedByType: "MANAGER" | "SUPPLIER_MANUAL" | "SUPPLIER_API" = validManager
        ? "MANAGER"
        : validApi
        ? "SUPPLIER_API"
        : "SUPPLIER_MANUAL";

      verifiedItems.push({
        productId,
        offerId: expectedOfferId,
        confirmationId: matching.id,
        confirmedPrice: matching.confirmedPrice,
        availableQuantity: matching.availableQuantity,
        status: matching.status,
        source: matching.source,
        approvedByType,
        verifiedBy: matching.verifiedBy,
        verifiedByRole: matching.verifiedByRole,
        verifiedAt: matching.verifiedAt,
        note: matching.note,
      });
    }

    return {
      ok: failures.length === 0,
      failures,
      verifiedItems,
    };
  },

  // =========================================================================
  // Support Ecosystem, Multimodal Attachments, Tickets, Reports, Owner Decisions, Legal & Consents
  // =========================================================================

  listAllSupportSessions(limit = 100): any[] {
    const rows = db.prepare(`
      SELECT data_encrypted, updated_at FROM support_sessions
      ORDER BY updated_at DESC
      LIMIT ?
    `).all(limit) as Array<{ data_encrypted: string; updated_at: string }>;
    return rows
      .map((row) => {
        try {
          return CryptoVault.decryptJson(row.data_encrypted, null);
        } catch {
          return null;
        }
      })
      .filter(Boolean);
  },

  // Private Support Attachments
  saveSupportAttachment(att: {
    id: string;
    sessionId?: string;
    ticketId?: string;
    ownerKey: string;
    filenameStored: string;
    originalName: string;
    mimeType: string;
    sizeBytes: number;
    sha256: string;
    retainedUntil?: string;
  }) {
    const nowIso = new Date().toISOString();
    const ownerKey = String(att.ownerKey || "").trim();
    const ownerBlind = CryptoVault.blindIndex(ownerKey);
    db.prepare(`
      INSERT INTO support_attachments (
        id, session_id, ticket_id, owner_key, owner_blind_index, filename_stored, original_name,
        mime_type, size_bytes, sha256, retained_until, deleted_at, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?)
    `).run(
      att.id,
      att.sessionId || null,
      att.ticketId || null,
      ownerKey ? CryptoVault.encryptString(ownerKey) : "",
      ownerBlind,
      att.filenameStored,
      String(att.originalName || "").slice(0, 140),
      att.mimeType,
      Math.max(0, Number(att.sizeBytes || 0)),
      att.sha256,
      att.retainedUntil || null,
      nowIso
    );
    return this.getSupportAttachmentById(att.id);
  },

  getSupportAttachmentById(id: string): {
    id: string;
    sessionId?: string;
    ticketId?: string;
    ownerKey: string;
    ownerBlindIndex: string;
    filenameStored: string;
    originalName: string;
    mimeType: string;
    sizeBytes: number;
    sha256: string;
    retainedUntil?: string;
    deletedAt?: string;
    createdAt: string;
  } | null {
    const row = db.prepare(`SELECT * FROM support_attachments WHERE id = ? LIMIT 1`).get(id) as any;
    if (!row) return null;
    return {
      id: row.id,
      sessionId: row.session_id || undefined,
      ticketId: row.ticket_id || undefined,
      ownerKey: row.owner_key ? CryptoVault.decryptString(row.owner_key) : "",
      ownerBlindIndex: row.owner_blind_index,
      filenameStored: row.filename_stored,
      originalName: row.original_name || "",
      mimeType: row.mime_type,
      sizeBytes: Number(row.size_bytes || 0),
      sha256: row.sha256 || "",
      retainedUntil: row.retained_until || undefined,
      deletedAt: row.deleted_at || undefined,
      createdAt: row.created_at,
    };
  },

  // Problem & AI Error Reports (Idempotent)
  createSupportReport(input: {
    idempotencyKey: string;
    sessionId: string;
    messageId?: string;
    ownerKey: string;
    category: string;
    severity?: string;
    note?: string;
    contextSnippet?: any;
  }): { created: boolean; report: any } {
    const existing = db.prepare(`SELECT * FROM support_reports WHERE idempotency_key = ? LIMIT 1`).get(input.idempotencyKey) as any;
    if (existing) {
      return { created: false, report: this._hydrateSupportReport(existing) };
    }
    const id = `RPT-${crypto.randomInt(100000, 999999)}`;
    const nowIso = new Date().toISOString();
    const ownerBlind = CryptoVault.blindIndex(String(input.ownerKey || "anon"));
    db.prepare(`
      INSERT INTO support_reports (
        id, idempotency_key, session_id, message_id, owner_blind_index, category, severity,
        note_encrypted, context_snippet_encrypted, status, internal_notes_encrypted, corrective_action,
        reviewed_by, reviewed_at, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'NEW', '', '', NULL, NULL, ?, ?)
    `).run(
      id,
      input.idempotencyKey,
      input.sessionId,
      input.messageId || null,
      ownerBlind,
      input.category,
      input.severity || "MEDIUM",
      input.note ? CryptoVault.encryptString(input.note.slice(0, 1500)) : "",
      input.contextSnippet ? CryptoVault.encryptJson(input.contextSnippet) : "",
      nowIso,
      nowIso
    );
    const createdRow = db.prepare(`SELECT * FROM support_reports WHERE id = ? LIMIT 1`).get(id) as any;
    return { created: true, report: this._hydrateSupportReport(createdRow) };
  },

  _hydrateSupportReport(row: any) {
    if (!row) return null;
    return {
      id: row.id,
      sessionId: row.session_id,
      messageId: row.message_id || undefined,
      category: row.category,
      severity: row.severity || "MEDIUM",
      note: row.note_encrypted ? CryptoVault.decryptString(row.note_encrypted) : "",
      contextSnippet: row.context_snippet_encrypted ? CryptoVault.decryptJson(row.context_snippet_encrypted, null) : null,
      status: row.status || "NEW",
      internalNotes: row.internal_notes_encrypted ? CryptoVault.decryptString(row.internal_notes_encrypted) : "",
      correctiveAction: row.corrective_action || "",
      reviewedBy: row.reviewed_by || undefined,
      reviewedAt: row.reviewed_at || undefined,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  },

  listSupportReports(filters?: { category?: string; status?: string; severity?: string; limit?: number }): any[] {
    const clauses: string[] = [];
    const params: any[] = [];
    if (filters?.category && filters.category !== "ALL") {
      clauses.push("category = ?");
      params.push(filters.category);
    }
    if (filters?.status && filters.status !== "ALL") {
      clauses.push("status = ?");
      params.push(filters.status);
    }
    if (filters?.severity && filters.severity !== "ALL") {
      clauses.push("severity = ?");
      params.push(filters.severity);
    }
    const where = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";
    const limit = Math.min(200, Math.max(1, Number(filters?.limit || 100)));
    const rows = db.prepare(`SELECT * FROM support_reports ${where} ORDER BY created_at DESC LIMIT ?`).all(...params, limit) as any[];
    return rows.map((r) => this._hydrateSupportReport(r));
  },

  updateSupportReport(
    id: string,
    patch: {
      status?: "NEW" | "UNDER_REVIEW" | "RESOLVED" | "DISMISSED";
      severity?: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
      internalNotes?: string;
      correctiveAction?: string;
      reviewedBy?: string;
    }
  ) {
    const existing = db.prepare(`SELECT * FROM support_reports WHERE id = ? LIMIT 1`).get(id) as any;
    if (!existing) return null;
    const nowIso = new Date().toISOString();
    const nextStatus = patch.status || existing.status;
    const nextSeverity = patch.severity || existing.severity;
    const nextNotes =
      patch.internalNotes !== undefined
        ? patch.internalNotes
          ? CryptoVault.encryptString(patch.internalNotes.slice(0, 2000))
          : ""
        : existing.internal_notes_encrypted;
    const nextCorrective =
      patch.correctiveAction !== undefined ? String(patch.correctiveAction || "").slice(0, 1000) : existing.corrective_action;
    db.prepare(`
      UPDATE support_reports
      SET status = ?, severity = ?, internal_notes_encrypted = ?, corrective_action = ?,
          reviewed_by = COALESCE(?, reviewed_by), reviewed_at = COALESCE(?, reviewed_at), updated_at = ?
      WHERE id = ?
    `).run(
      nextStatus,
      nextSeverity,
      nextNotes,
      nextCorrective,
      patch.reviewedBy || null,
      patch.reviewedBy ? nowIso : null,
      nowIso,
      id
    );
    const updated = db.prepare(`SELECT * FROM support_reports WHERE id = ? LIMIT 1`).get(id) as any;
    return this._hydrateSupportReport(updated);
  },

  // Unified Tickets
  _hydrateSupportTicket(row: any, includeMessages = true) {
    if (!row) return null;
    const messages = includeMessages
      ? (db.prepare(`SELECT * FROM support_ticket_messages WHERE ticket_id = ? ORDER BY created_at ASC`).all(row.id) as any[]).map((m) => ({
          id: m.id,
          ticketId: m.ticket_id,
          senderType: m.sender_type,
          senderActor: m.sender_actor,
          text: m.text_encrypted ? CryptoVault.decryptString(m.text_encrypted) : "",
          attachmentIds: JSON.parse(m.attachment_ids_json || "[]"),
          createdAt: m.created_at,
        }))
      : [];
    const lastReply = [...messages].reverse().find((m) => m.senderType === "ADMIN" || m.senderType === "SUPPORT_AGENT" || m.senderType === "OWNER");
    return {
      id: row.id,
      ticketNumber: row.ticket_number,
      source: row.source || "CONTACT_FORM",
      sessionId: row.session_id || undefined,
      customerPhone: row.customer_phone_encrypted ? CryptoVault.decryptString(row.customer_phone_encrypted) : "",
      contact: row.customer_contact_encrypted ? CryptoVault.decryptString(row.customer_contact_encrypted) : "",
      customerName: row.customer_name_encrypted ? CryptoVault.decryptString(row.customer_name_encrypted) : "",
      subject: row.subject,
      category: row.category || "general",
      priority: row.priority || "NORMAL",
      status: row.status || "NEW",
      assignedTo: row.assigned_to || undefined,
      contextPacket: row.context_packet_encrypted ? CryptoVault.decryptJson(row.context_packet_encrypted, null) : null,
      internalNotes: row.internal_notes_encrypted ? CryptoVault.decryptString(row.internal_notes_encrypted) : "",
      ownerDecisionStatus: row.owner_decision_status || "NONE",
      ownerDecisionBy: row.owner_decision_by || undefined,
      ownerDecisionAt: row.owner_decision_at || undefined,
      ownerDecisionNote: row.owner_decision_note || undefined,
      firstResponseAt: row.first_response_at || undefined,
      resolvedAt: row.resolved_at || undefined,
      adminReply: lastReply?.text || undefined,
      repliedAt: lastReply?.createdAt || undefined,
      messages,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  },

  createSupportTicket(input: {
    source?: "CHAT_ESCALATION" | "CONTACT_FORM" | "OFFLINE_HANDOFF" | "DELETION_REQUEST" | "OWNER_ESCALATION";
    sessionId?: string;
    ownerKey: string;
    customerPhone?: string;
    contact?: string;
    customerName?: string;
    subject: string;
    category?: string;
    priority?: "LOW" | "NORMAL" | "HIGH" | "URGENT";
    status?: "NEW" | "UNDER_REVIEW" | "WAITING_CUSTOMER" | "AWAITING_OWNER_DECISION" | "ANSWERED" | "CLOSED";
    initialMessage: string;
    senderActor?: string;
    attachmentIds?: string[];
    contextPacket?: any;
  }) {
    const id = `tkt_${Date.now()}_${crypto.randomUUID().slice(0, 6)}`;
    let ticketNumber = `TKT-${crypto.randomInt(10000, 100000)}`;
    for (let i = 0; i < 5; i++) {
      const clash = db.prepare(`SELECT id FROM support_tickets WHERE ticket_number = ? LIMIT 1`).get(ticketNumber);
      if (!clash) break;
      ticketNumber = `TKT-${crypto.randomInt(10000, 100000)}`;
    }
    const nowIso = new Date().toISOString();
    const cleanOwner = String(input.ownerKey || input.customerPhone || input.contact || id).trim();
    const ownerBlind = CryptoVault.blindIndex(cleanOwner);
    const status = input.status || "NEW";
    const ownerDecisionStatus = status === "AWAITING_OWNER_DECISION" ? "PENDING" : "NONE";

    db.prepare(`
      INSERT INTO support_tickets (
        id, ticket_number, source, session_id, owner_blind_index,
        customer_phone_encrypted, customer_contact_encrypted, customer_name_encrypted,
        subject, category, priority, status, assigned_to, context_packet_encrypted,
        internal_notes_encrypted, owner_decision_status, first_response_at, resolved_at, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, '', ?, NULL, NULL, ?, ?)
    `).run(
      id,
      ticketNumber,
      input.source || "CONTACT_FORM",
      input.sessionId || null,
      ownerBlind,
      input.customerPhone ? CryptoVault.encryptString(input.customerPhone) : "",
      input.contact ? CryptoVault.encryptString(input.contact) : "",
      input.customerName ? CryptoVault.encryptString(input.customerName) : "",
      String(input.subject || "درخواست پشتیبانی").slice(0, 160),
      String(input.category || "general").slice(0, 60),
      input.priority || "NORMAL",
      status,
      input.contextPacket ? CryptoVault.encryptJson(input.contextPacket) : "",
      ownerDecisionStatus,
      nowIso,
      nowIso
    );

    if (input.initialMessage && input.initialMessage.trim()) {
      this.addSupportTicketMessage({
        ticketId: id,
        senderType: "CUSTOMER",
        senderActor: input.senderActor || input.customerName || "مشتری",
        text: input.initialMessage.trim(),
        attachmentIds: input.attachmentIds || [],
      });
    }

    return this.getSupportTicketByIdOrNumber(id)!;
  },

  addSupportTicketMessage(input: {
    ticketId: string;
    senderType: "CUSTOMER" | "AI" | "SUPPORT_AGENT" | "ADMIN" | "OWNER" | "SYSTEM";
    senderActor: string;
    text: string;
    attachmentIds?: string[];
  }) {
    const tkt = db.prepare(`SELECT id, first_response_at FROM support_tickets WHERE id = ? LIMIT 1`).get(input.ticketId) as any;
    if (!tkt) return null;
    const msgId = `tmsg_${Date.now()}_${crypto.randomUUID().slice(0, 6)}`;
    const nowIso = new Date().toISOString();
    db.prepare(`
      INSERT INTO support_ticket_messages (id, ticket_id, sender_type, sender_actor, text_encrypted, attachment_ids_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
      msgId,
      input.ticketId,
      input.senderType,
      String(input.senderActor || "user").slice(0, 80),
      CryptoVault.encryptString(String(input.text || "").slice(0, 4000)),
      JSON.stringify(Array.isArray(input.attachmentIds) ? input.attachmentIds.slice(0, 10) : []),
      nowIso
    );
    const isHumanStaff = input.senderType === "SUPPORT_AGENT" || input.senderType === "ADMIN" || input.senderType === "OWNER";
    db.prepare(`
      UPDATE support_tickets
      SET updated_at = ?,
          first_response_at = CASE WHEN ? = 1 AND first_response_at IS NULL THEN ? ELSE first_response_at END
      WHERE id = ?
    `).run(nowIso, isHumanStaff ? 1 : 0, nowIso, input.ticketId);
    return {
      id: msgId,
      ticketId: input.ticketId,
      senderType: input.senderType,
      senderActor: input.senderActor,
      text: input.text,
      attachmentIds: input.attachmentIds || [],
      createdAt: nowIso,
    };
  },

  getSupportTicketByIdOrNumber(idOrNumber: string) {
    const clean = String(idOrNumber || "").trim();
    if (!clean) return null;
    const row = db.prepare(`
      SELECT * FROM support_tickets WHERE id = ? OR UPPER(ticket_number) = UPPER(?) LIMIT 1
    `).get(clean, clean) as any;
    return row ? this._hydrateSupportTicket(row, true) : null;
  },

  getSupportTicketOwnerBlindIndex(idOrNumber: string): string {
    const clean = String(idOrNumber || "").trim();
    const row = db.prepare(`
      SELECT owner_blind_index FROM support_tickets WHERE id = ? OR UPPER(ticket_number) = UPPER(?) LIMIT 1
    `).get(clean, clean) as { owner_blind_index?: string } | undefined;
    return row?.owner_blind_index || "";
  },

  listSupportTicketsByOwner(ownerKey: string): any[] {
    const clean = String(ownerKey || "").trim();
    if (!clean) return [];
    const blind = CryptoVault.blindIndex(clean);
    const rows = db.prepare(`
      SELECT * FROM support_tickets WHERE owner_blind_index = ? ORDER BY updated_at DESC LIMIT 60
    `).all(blind) as any[];
    return rows.map((r) => this._hydrateSupportTicket(r, true));
  },

  listAllSupportTickets(filters?: { status?: string; source?: string; category?: string; limit?: number }): any[] {
    const clauses: string[] = [];
    const params: any[] = [];
    if (filters?.status && filters.status !== "ALL") {
      clauses.push("status = ?");
      params.push(filters.status);
    }
    if (filters?.source && filters.source !== "ALL") {
      clauses.push("source = ?");
      params.push(filters.source);
    }
    if (filters?.category && filters.category !== "ALL") {
      clauses.push("category = ?");
      params.push(filters.category);
    }
    const where = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";
    const limit = Math.min(200, Math.max(1, Number(filters?.limit || 120)));
    const rows = db.prepare(`SELECT * FROM support_tickets ${where} ORDER BY updated_at DESC LIMIT ?`).all(...params, limit) as any[];
    return rows.map((r) => this._hydrateSupportTicket(r, true));
  },

  updateSupportTicket(
    idOrNumber: string,
    patch: {
      status?: string;
      priority?: string;
      assignedTo?: string | null;
      internalNotes?: string;
      category?: string;
      ownerDecisionStatus?: string;
      ownerDecisionBy?: string;
      ownerDecisionAt?: string;
      ownerDecisionNote?: string;
    }
  ) {
    const existing = db.prepare(`
      SELECT * FROM support_tickets WHERE id = ? OR UPPER(ticket_number) = UPPER(?) LIMIT 1
    `).get(idOrNumber, idOrNumber) as any;
    if (!existing) return null;
    const nowIso = new Date().toISOString();
    const nextStatus = patch.status || existing.status;
    const nextResolvedAt =
      nextStatus === "ANSWERED" || nextStatus === "CLOSED"
        ? existing.resolved_at || nowIso
        : existing.resolved_at;
    const nextInternalNotes =
      patch.internalNotes !== undefined
        ? patch.internalNotes
          ? CryptoVault.encryptString(patch.internalNotes.slice(0, 3000))
          : ""
        : existing.internal_notes_encrypted;

    db.prepare(`
      UPDATE support_tickets
      SET status = ?,
          priority = ?,
          category = ?,
          assigned_to = ?,
          internal_notes_encrypted = ?,
          owner_decision_status = ?,
          owner_decision_by = COALESCE(?, owner_decision_by),
          owner_decision_at = COALESCE(?, owner_decision_at),
          owner_decision_note = COALESCE(?, owner_decision_note),
          resolved_at = ?,
          updated_at = ?
      WHERE id = ?
    `).run(
      nextStatus,
      patch.priority || existing.priority,
      patch.category || existing.category,
      patch.assignedTo !== undefined ? patch.assignedTo : existing.assigned_to,
      nextInternalNotes,
      patch.ownerDecisionStatus || existing.owner_decision_status,
      patch.ownerDecisionBy || null,
      patch.ownerDecisionAt || null,
      patch.ownerDecisionNote || null,
      nextResolvedAt,
      nowIso,
      existing.id
    );
    return this.getSupportTicketByIdOrNumber(existing.id);
  },

  // Sourcing Requests (Scenario C)
  createSourcingRequest(input: {
    idempotencyKey: string;
    sessionId?: string;
    ownerKey: string;
    productName: string;
    intendedUse?: string;
    specs?: string;
    contact?: string;
    consentGiven: boolean;
  }) {
    const existing = db.prepare(`SELECT * FROM support_sourcing_requests WHERE idempotency_key = ? LIMIT 1`).get(input.idempotencyKey) as any;
    if (existing) {
      return {
        created: false,
        request: {
          id: existing.id,
          sessionId: existing.session_id || undefined,
          productName: existing.product_name,
          intendedUse: existing.intended_use,
          specs: existing.specs,
          contact: existing.contact_encrypted ? CryptoVault.decryptString(existing.contact_encrypted) : "",
          consentGiven: Boolean(existing.consent_given),
          status: existing.status,
          adminNote: existing.admin_note || "",
          createdAt: existing.created_at,
          updatedAt: existing.updated_at,
        },
      };
    }
    const id = `SRC-${crypto.randomInt(10000, 100000)}`;
    const nowIso = new Date().toISOString();
    const ownerBlind = CryptoVault.blindIndex(String(input.ownerKey || "anon"));
    db.prepare(`
      INSERT INTO support_sourcing_requests (
        id, idempotency_key, session_id, owner_blind_index, product_name, intended_use, specs,
        contact_encrypted, consent_given, status, admin_note, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'NEW', '', ?, ?)
    `).run(
      id,
      input.idempotencyKey,
      input.sessionId || null,
      ownerBlind,
      String(input.productName || "").slice(0, 180),
      String(input.intendedUse || "").slice(0, 300),
      String(input.specs || "").slice(0, 500),
      input.contact ? CryptoVault.encryptString(String(input.contact).slice(0, 120)) : "",
      input.consentGiven ? 1 : 0,
      nowIso,
      nowIso
    );
    return {
      created: true,
      request: {
        id,
        sessionId: input.sessionId || undefined,
        productName: input.productName,
        intendedUse: input.intendedUse || "",
        specs: input.specs || "",
        contact: input.contact || "",
        consentGiven: input.consentGiven,
        status: "NEW",
        adminNote: "",
        createdAt: nowIso,
        updatedAt: nowIso,
      },
    };
  },

  listSourcingRequests(limit = 100): any[] {
    const rows = db.prepare(`SELECT * FROM support_sourcing_requests ORDER BY created_at DESC LIMIT ?`).all(limit) as any[];
    return rows.map((r) => ({
      id: r.id,
      sessionId: r.session_id || undefined,
      productName: r.product_name,
      intendedUse: r.intended_use,
      specs: r.specs,
      contact: r.contact_encrypted ? CryptoVault.decryptString(r.contact_encrypted) : "",
      consentGiven: Boolean(r.consent_given),
      status: r.status,
      adminNote: r.admin_note || "",
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }));
  },

  updateSourcingRequest(id: string, patch: { status?: string; adminNote?: string }) {
    const existing = db.prepare(`SELECT * FROM support_sourcing_requests WHERE id = ? LIMIT 1`).get(id) as any;
    if (!existing) return null;
    const nowIso = new Date().toISOString();
    db.prepare(`
      UPDATE support_sourcing_requests SET status = ?, admin_note = ?, updated_at = ? WHERE id = ?
    `).run(
      patch.status || existing.status,
      patch.adminNote !== undefined ? patch.adminNote.slice(0, 1000) : existing.admin_note,
      nowIso,
      id
    );
    const updated = db.prepare(`SELECT * FROM support_sourcing_requests WHERE id = ? LIMIT 1`).get(id) as any;
    return {
      id: updated.id,
      sessionId: updated.session_id || undefined,
      productName: updated.product_name,
      intendedUse: updated.intended_use,
      specs: updated.specs,
      contact: updated.contact_encrypted ? CryptoVault.decryptString(updated.contact_encrypted) : "",
      consentGiven: Boolean(updated.consent_given),
      status: updated.status,
      adminNote: updated.admin_note || "",
      createdAt: updated.created_at,
      updatedAt: updated.updated_at,
    };
  },

  // Owner-Only Decisions
  createOwnerDecision(input: {
    ticketId?: string;
    sessionId?: string;
    ownerKey: string;
    decisionType: string;
    summary: string;
    evidence?: any;
    requestedAmount?: number;
  }) {
    const id = `DEC-${crypto.randomInt(10000, 100000)}`;
    const nowIso = new Date().toISOString();
    const ownerBlind = CryptoVault.blindIndex(String(input.ownerKey || "anon"));
    db.prepare(`
      INSERT INTO support_owner_decisions (
        id, ticket_id, session_id, owner_blind_index, decision_type, summary, evidence_encrypted,
        requested_amount, status, decided_by, decided_by_role, decision_note, customer_notified_at, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', NULL, NULL, '', NULL, ?, ?)
    `).run(
      id,
      input.ticketId || null,
      input.sessionId || null,
      ownerBlind,
      input.decisionType,
      String(input.summary || "").slice(0, 500),
      input.evidence ? CryptoVault.encryptJson(input.evidence) : "",
      Math.max(0, Math.round(Number(input.requestedAmount || 0))),
      nowIso,
      nowIso
    );
    return this.getOwnerDecisionById(id)!;
  },

  _hydrateOwnerDecision(row: any) {
    if (!row) return null;
    return {
      id: row.id,
      ticketId: row.ticket_id || undefined,
      sessionId: row.session_id || undefined,
      decisionType: row.decision_type,
      summary: row.summary,
      evidence: row.evidence_encrypted ? CryptoVault.decryptJson(row.evidence_encrypted, null) : null,
      requestedAmount: Number(row.requested_amount || 0),
      status: row.status,
      decidedBy: row.decided_by || undefined,
      decidedByRole: row.decided_by_role || undefined,
      decisionNote: row.decision_note || "",
      customerNotifiedAt: row.customer_notified_at || undefined,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  },

  getOwnerDecisionById(id: string) {
    const row = db.prepare(`SELECT * FROM support_owner_decisions WHERE id = ? LIMIT 1`).get(id) as any;
    return this._hydrateOwnerDecision(row);
  },

  listOwnerDecisions(status?: string, limit = 100): any[] {
    const rows =
      status && status !== "ALL"
        ? (db.prepare(`SELECT * FROM support_owner_decisions WHERE status = ? ORDER BY created_at DESC LIMIT ?`).all(status, limit) as any[])
        : (db.prepare(`SELECT * FROM support_owner_decisions ORDER BY created_at DESC LIMIT ?`).all(limit) as any[]);
    return rows.map((r) => this._hydrateOwnerDecision(r));
  },

  decideOwnerDecision(
    id: string,
    input: {
      decision: "APPROVED" | "REJECTED";
      decidedBy: string;
      decidedByRole: string;
      decisionNote: string;
      notifyCustomer?: boolean;
    }
  ) {
    const existing = this.getOwnerDecisionById(id);
    if (!existing) return null;
    const nowIso = new Date().toISOString();
    const notifiedAt = input.notifyCustomer !== false ? nowIso : null;
    db.prepare(`
      UPDATE support_owner_decisions
      SET status = ?, decided_by = ?, decided_by_role = ?, decision_note = ?,
          customer_notified_at = COALESCE(?, customer_notified_at), updated_at = ?
      WHERE id = ?
    `).run(
      input.decision,
      input.decidedBy,
      input.decidedByRole,
      String(input.decisionNote || "").slice(0, 1000),
      notifiedAt,
      nowIso,
      id
    );

    if (existing.ticketId) {
      const nextTktStatus = input.decision === "APPROVED" ? "ANSWERED" : "ANSWERED";
      this.updateSupportTicket(existing.ticketId, {
        status: nextTktStatus,
        ownerDecisionStatus: input.decision,
        ownerDecisionBy: input.decidedBy,
        ownerDecisionAt: nowIso,
        ownerDecisionNote: input.decisionNote,
      });
    }

    const opId = `oplog_${Date.now()}_${crypto.randomUUID().slice(0, 6)}`;
    db.prepare(`
      INSERT INTO admin_operation_logs (id, operation_type, mode, target_type, target_id, actor, actor_role, reason, details_json, created_at)
      VALUES (?, ?, 'MANUAL', 'OWNER_DECISION', ?, ?, ?, ?, ?, ?)
    `).run(
      opId,
      `OWNER_DECISION_${input.decision}`,
      id,
      input.decidedBy,
      input.decidedByRole,
      input.decisionNote || "",
      JSON.stringify({ ticketId: existing.ticketId, sessionId: existing.sessionId, decisionType: existing.decisionType }),
      nowIso
    );

    return this.getOwnerDecisionById(id);
  },

  // Live Human Agent Presence (Heartbeat-Derived, Zero Fake Availability)
  upsertAgentPresence(input: {
    username: string;
    displayName: string;
    role: string;
    isOnline: boolean;
    maxConcurrent?: number;
  }) {
    const nowIso = new Date().toISOString();
    db.prepare(`
      INSERT INTO support_agent_presence (username, display_name, role, is_online, last_heartbeat_at, max_concurrent, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(username) DO UPDATE SET
        display_name = excluded.display_name,
        role = excluded.role,
        is_online = excluded.is_online,
        last_heartbeat_at = excluded.last_heartbeat_at,
        max_concurrent = excluded.max_concurrent,
        updated_at = excluded.updated_at
    `).run(
      input.username,
      input.displayName,
      input.role,
      input.isOnline ? 1 : 0,
      nowIso,
      Math.max(1, Math.min(20, Number(input.maxConcurrent || 5))),
      nowIso
    );
    return this.getLiveSupportAvailability();
  },

  getLiveSupportAvailability(): {
    liveAvailable: boolean;
    onlineAgentsCount: number;
    onlineAgents: Array<{ username: string; displayName: string; role: string; lastHeartbeatAt: string }>;
    checkedAt: string;
  } {
    const cutoffIso = new Date(Date.now() - 3 * 60 * 1000).toISOString();
    const rows = db.prepare(`
      SELECT username, display_name, role, is_online, last_heartbeat_at
      FROM support_agent_presence
      WHERE is_online = 1 AND last_heartbeat_at >= ?
      ORDER BY last_heartbeat_at DESC
    `).all(cutoffIso) as any[];
    const onlineAgents = rows.map((r) => ({
      username: r.username,
      displayName: r.display_name,
      role: r.role,
      lastHeartbeatAt: r.last_heartbeat_at,
    }));
    return {
      liveAvailable: onlineAgents.length > 0,
      onlineAgentsCount: onlineAgents.length,
      onlineAgents,
      checkedAt: new Date().toISOString(),
    };
  },

  // Customer Consents Ledger
  recordCustomerConsent(input: {
    phone?: string;
    visitorId?: string;
    category: string;
    accepted: boolean;
    documentSlug?: string;
    documentVersion?: string;
    channel?: "WEB" | "SMS" | "EMAIL";
    ipHash?: string;
    userAgentShort?: string;
  }) {
    const id = `cns_${Date.now()}_${crypto.randomUUID().slice(0, 6)}`;
    const nowIso = new Date().toISOString();
    const phoneBlind = input.phone ? CryptoVault.blindIndex(input.phone.trim()) : "";
    db.prepare(`
      INSERT INTO customer_consents (
        id, phone_blind_index, visitor_id, category, accepted, document_slug, document_version,
        channel, ip_hash, user_agent_short, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      phoneBlind,
      String(input.visitorId || "").slice(0, 100),
      input.category,
      input.accepted ? 1 : 0,
      input.documentSlug || "",
      input.documentVersion || "1.0.0",
      input.channel || "WEB",
      input.ipHash || "",
      String(input.userAgentShort || "").slice(0, 120),
      nowIso
    );
    return {
      id,
      category: input.category,
      accepted: input.accepted,
      documentSlug: input.documentSlug || "",
      documentVersion: input.documentVersion || "1.0.0",
      channel: input.channel || "WEB",
      createdAt: nowIso,
    };
  },

  assessCustomerLoginRisk(input: { phone: string; userAgent?: string; ipHash?: string }) {
    const phoneBlind = CryptoVault.blindIndex(input.phone.trim());
    const userAgentHash = input.userAgent ? CryptoVault.blindIndex(input.userAgent).slice(0, 32) : "";
    const now = Date.now();
    const rows = db.prepare(`
      SELECT user_agent_hash, ip_hash, created_at
      FROM customer_sessions
      WHERE phone_blind_index = ? AND created_at >= ?
      ORDER BY created_at DESC
      LIMIT 30
    `).all(phoneBlind, new Date(now - 30 * 24 * 60 * 60 * 1000).toISOString()) as Array<{ user_agent_hash: string; ip_hash: string; created_at: string }>;
    const isNewDevice = Boolean(userAgentHash) && !rows.some((row) => row.user_agent_hash === userAgentHash);
    const isNewIp = Boolean(input.ipHash) && rows.length > 0 && !rows.some((row) => row.ip_hash === input.ipHash);
    const recentSessionCount = rows.filter((row) => now - new Date(row.created_at).getTime() <= 10 * 60 * 1000).length;
    return { isNewDevice, isNewIp, recentSessionCount, suspicious: isNewDevice && isNewIp && recentSessionCount >= 2 };
  },

  createCustomerSession(input: { phone: string; sessionId: string; userAgent?: string; ipHash?: string; expiresAt: string }) {
    const now = new Date().toISOString();
    db.prepare("DELETE FROM customer_sessions WHERE expires_at < ? OR (revoked_at IS NOT NULL AND revoked_at < ?)").run(now, new Date(Date.now() - 90 * 24 * 60 * 60 * 1000).toISOString());
    const phoneBlind = CryptoVault.blindIndex(input.phone.trim());
    const sessionHash = CryptoVault.blindIndex(`customer-session:${input.sessionId}`);
    db.prepare(`
      INSERT INTO customer_sessions (session_id_hash, phone_blind_index, user_agent_hash, ip_hash, created_at, last_seen_at, expires_at, revoked_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, NULL)
    `).run(sessionHash, phoneBlind, input.userAgent ? CryptoVault.blindIndex(input.userAgent).slice(0, 32) : "", input.ipHash || "", now, now, input.expiresAt);
    return { createdAt: now, expiresAt: input.expiresAt };
  },

  isCustomerSessionActive(sessionId: string, phone: string): boolean {
    if (!sessionId || !phone) return false;
    const row = db.prepare(`
      SELECT s.expires_at, s.revoked_at, a.is_verified
      FROM customer_sessions s
      JOIN customer_accounts a ON a.phone_blind_index = s.phone_blind_index
      WHERE s.session_id_hash = ? AND s.phone_blind_index = ?
      LIMIT 1
    `).get(CryptoVault.blindIndex(`customer-session:${sessionId}`), CryptoVault.blindIndex(phone.trim())) as any;
    return Boolean(row && !row.revoked_at && row.is_verified && new Date(row.expires_at).getTime() > Date.now());
  },

  revokeCustomerSession(sessionId: string, phone: string): boolean {
    if (!sessionId || !phone) return false;
    const result = db.prepare(`
      UPDATE customer_sessions SET revoked_at = ?
      WHERE session_id_hash = ? AND phone_blind_index = ? AND revoked_at IS NULL
    `).run(new Date().toISOString(), CryptoVault.blindIndex(`customer-session:${sessionId}`), CryptoVault.blindIndex(phone.trim()));
    return Number(result.changes) > 0;
  },

  revokeAllCustomerSessions(phone: string): number {
    const result = db.prepare(`
      UPDATE customer_sessions SET revoked_at = ?
      WHERE phone_blind_index = ? AND revoked_at IS NULL
    `).run(new Date().toISOString(), CryptoVault.blindIndex(phone.trim()));
    return Number(result.changes || 0);
  },

  hasMarketingSmsConsent(phone: string): boolean {
    return this.getCustomerConsentsByPhone(phone).marketingSms === true;
  },

  getCustomerConsentsByPhone(phone: string) {
    const phoneBlind = CryptoVault.blindIndex(phone.trim());
    const rows = db.prepare(`
      SELECT id, category, accepted, document_slug, document_version, channel, created_at
      FROM customer_consents
      WHERE phone_blind_index = ?
      ORDER BY created_at DESC
      LIMIT 100
    `).all(phoneBlind) as any[];
    const latestByCatChannel: Record<string, { accepted: boolean; version: string; channel: string; createdAt: string }> = {};
    for (const r of rows) {
      const key = `${r.category}:${r.channel}`;
      if (!latestByCatChannel[key]) {
        latestByCatChannel[key] = {
          accepted: Boolean(r.accepted),
          version: r.document_version,
          channel: r.channel,
          createdAt: r.created_at,
        };
      }
    }
    const smsConsent = latestByCatChannel["MARKETING_SMS:SMS"] || latestByCatChannel["MARKETING_SMS:WEB"];
    const emailConsent = latestByCatChannel["MARKETING_EMAIL:EMAIL"] || latestByCatChannel["MARKETING_EMAIL:WEB"];
    const termsConsent = latestByCatChannel["TERMS_OF_USE:WEB"];
    const privacyConsent = latestByCatChannel["PRIVACY_NECESSARY:WEB"];
    return {
      termsAccepted: Boolean(termsConsent?.accepted),
      privacyAccepted: Boolean(privacyConsent?.accepted),
      marketingSms: Boolean(smsConsent?.accepted),
      marketingEmail: Boolean(emailConsent?.accepted),
      latest: latestByCatChannel,
      history: rows.map((r) => ({
        id: r.id,
        category: r.category,
        accepted: Boolean(r.accepted),
        documentSlug: r.document_slug,
        documentVersion: r.document_version,
        channel: r.channel,
        createdAt: r.created_at,
      })),
    };
  },

  // Versioned Legal Documents
  listLegalDocuments() {
    const rows = db.prepare(`SELECT * FROM legal_documents ORDER BY slug ASC`).all() as any[];
    return rows.map((r) => ({
      slug: r.slug,
      title: r.title,
      summary: r.summary,
      version: r.version,
      publishedAt: r.published_at,
      sections: JSON.parse(r.sections_json || "[]") as LegalDocumentSection[],
      ownerReviewFlags: JSON.parse(r.owner_review_flags_json || "[]") as string[],
      changeNote: r.change_note || "",
      updatedBy: r.updated_by || "system",
      updatedAt: r.updated_at,
    }));
  },

  getLegalDocumentBySlug(slug: string) {
    const clean = String(slug || "").trim().toLowerCase();
    const row = db.prepare(`SELECT * FROM legal_documents WHERE slug = ? LIMIT 1`).get(clean) as any;
    if (!row) return null;
    const versions = db.prepare(`
      SELECT id, version, title, change_note, published_at, updated_by
      FROM legal_document_versions
      WHERE slug = ?
      ORDER BY published_at DESC
      LIMIT 25
    `).all(clean) as any[];
    return {
      slug: row.slug,
      title: row.title,
      summary: row.summary,
      version: row.version,
      publishedAt: row.published_at,
      sections: JSON.parse(row.sections_json || "[]") as LegalDocumentSection[],
      ownerReviewFlags: JSON.parse(row.owner_review_flags_json || "[]") as string[],
      changeNote: row.change_note || "",
      updatedBy: row.updated_by || "system",
      updatedAt: row.updated_at,
      versions: versions.map((v) => ({
        id: v.id,
        version: v.version,
        title: v.title,
        changeNote: v.change_note || "",
        publishedAt: v.published_at,
        updatedBy: v.updated_by || "system",
      })),
    };
  },

  updateLegalDocument(
    slug: string,
    input: {
      title: string;
      summary: string;
      sections: LegalDocumentSection[];
      ownerReviewFlags?: string[];
      version?: string;
      changeNote?: string;
      updatedBy: string;
    }
  ) {
    const clean = String(slug || "").trim().toLowerCase();
    const existing = this.getLegalDocumentBySlug(clean);
    if (!existing) return null;
    const nowIso = new Date().toISOString();
    const parts = String(existing.version || "1.0.0").split(".").map((n) => parseInt(n, 10) || 0);
    const autoNextVer = `${parts[0] || 1}.${parts[1] || 0}.${(parts[2] || 0) + 1}`;
    const nextVersion = (input.version && input.version.trim()) || autoNextVer;
    const secJson = JSON.stringify(input.sections || []);
    const flagsJson = JSON.stringify(input.ownerReviewFlags || []);
    db.prepare(`
      UPDATE legal_documents
      SET title = ?, summary = ?, version = ?, published_at = ?, sections_json = ?,
          owner_review_flags_json = ?, change_note = ?, updated_by = ?, updated_at = ?
      WHERE slug = ?
    `).run(
      input.title.trim(),
      input.summary.trim(),
      nextVersion,
      nowIso,
      secJson,
      flagsJson,
      String(input.changeNote || "").trim(),
      input.updatedBy,
      nowIso,
      clean
    );
    db.prepare(`
      INSERT INTO legal_document_versions (
        id, slug, version, title, summary, sections_json, owner_review_flags_json, change_note, published_at, updated_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      `ldv_${clean}_${nextVersion}_${Date.now()}`,
      clean,
      nextVersion,
      input.title.trim(),
      input.summary.trim(),
      secJson,
      flagsJson,
      String(input.changeNote || "").trim(),
      nowIso,
      input.updatedBy
    );
    return this.getLegalDocumentBySlug(clean);
  },

  // Support AI Config & Knowledge Base
  getSupportAiConfig(): SupportAiConfig {
    const saved = this.getKvJson("support_ai_config_v1", null) as Partial<SupportAiConfig> | null;
    if (!saved) return DEFAULT_SUPPORT_AI_CONFIG;
    return {
      ...DEFAULT_SUPPORT_AI_CONFIG,
      ...saved,
      journeys: {
        ...DEFAULT_SUPPORT_AI_CONFIG.journeys,
        ...(saved.journeys || {}),
      },
    };
  },

  saveSupportAiConfig(patch: Partial<SupportAiConfig>): SupportAiConfig {
    const current = this.getSupportAiConfig();
    const next: SupportAiConfig = {
      ...current,
      ...patch,
      journeys: {
        ...current.journeys,
        ...(patch.journeys || {}),
      },
      escalationFailureThreshold: Math.max(1, Math.min(6, Number(patch.escalationFailureThreshold ?? current.escalationFailureThreshold))),
    };
    this.setKvJson("support_ai_config_v1", next);
    return next;
  },

  getSupportKnowledgeBase(): SupportKnowledgeEntry[] {
    const saved = this.getKvJson("support_knowledge_base_v1", null);
    return Array.isArray(saved) ? saved : DEFAULT_SUPPORT_KNOWLEDGE_ENTRIES;
  },

  saveSupportKnowledgeBase(entries: SupportKnowledgeEntry[]): SupportKnowledgeEntry[] {
    const clean = (Array.isArray(entries) ? entries : []).slice(0, 100);
    this.setKvJson("support_knowledge_base_v1", clean);
    return clean;
  },

  // Real DB-Derived Analytics for Support Management
  getSupportAnalyticsSummary() {
    const sessions = this.listAllSupportSessions(500);
    const totalConversations = sessions.length;
    const aiResolvedCount = sessions.filter((s) => s.status === "RESOLVED" && !s.flowState?.escalated).length;
    const humanEscalationsCount = sessions.filter((s) => s.status === "OPERATOR_REQUESTED" || Boolean(s.flowState?.escalated)).length;

    const ticketTotalRow = db.prepare(`SELECT COUNT(*) as c FROM support_tickets`).get() as { c: number };
    const ticketUnresolvedRow = db.prepare(`SELECT COUNT(*) as c FROM support_tickets WHERE status IN ('NEW', 'UNDER_REVIEW', 'WAITING_CUSTOMER', 'AWAITING_OWNER_DECISION')`).get() as { c: number };
    const awaitingOwnerRow = db.prepare(`SELECT COUNT(*) as c FROM support_owner_decisions WHERE status = 'PENDING'`).get() as { c: number };
    const sourcingCountRow = db.prepare(`SELECT COUNT(*) as c FROM support_sourcing_requests`).get() as { c: number };

    const reportRows = db.prepare(`SELECT category, status FROM support_reports`).all() as Array<{ category: string; status: string }>;
    const reportByCategory: Record<string, number> = {};
    for (const r of reportRows) {
      reportByCategory[r.category] = (reportByCategory[r.category] || 0) + 1;
    }

    const ticketCatRows = db.prepare(`SELECT category, COUNT(*) as c FROM support_tickets GROUP BY category ORDER BY c DESC`).all() as Array<{ category: string; c: number }>;

    // Compute handling time ONLY from tickets that actually have both created_at and first_response_at
    const responseRows = db.prepare(`
      SELECT created_at, first_response_at, resolved_at FROM support_tickets
      WHERE first_response_at IS NOT NULL
    `).all() as Array<{ created_at: string; first_response_at: string; resolved_at?: string }>;

    let avgFirstResponseMinutes: number | null = null;
    if (responseRows.length > 0) {
      const diffs = responseRows
        .map((r) => (Date.parse(r.first_response_at) - Date.parse(r.created_at)) / 60000)
        .filter((d) => Number.isFinite(d) && d >= 0);
      if (diffs.length > 0) {
        avgFirstResponseMinutes = Math.round(diffs.reduce((a, b) => a + b, 0) / diffs.length);
      }
    }

    return {
      totalConversations,
      totalTickets: Number(ticketTotalRow?.c || 0),
      aiResolvedCount,
      humanEscalationsCount,
      unresolvedCasesCount: Number(ticketUnresolvedRow?.c || 0),
      awaitingOwnerDecisionsCount: Number(awaitingOwnerRow?.c || 0),
      totalReportsCount: reportRows.length,
      openReportsCount: reportRows.filter((r) => r.status === "NEW" || r.status === "UNDER_REVIEW").length,
      sourcingRequestsCount: Number(sourcingCountRow?.c || 0),
      avgFirstResponseMinutes,
      firstResponseSampleSize: responseRows.length,
      reportByCategory,
      topTicketCategories: ticketCatRows.map((x) => ({ category: x.category, count: Number(x.c || 0) })),
      liveAvailability: this.getLiveSupportAvailability(),
    };
  },

  // ============================================================================
  // WATCHLIST BEST-SELLER HUNTER & SUPPLIER MATCHING STORAGE
  // ============================================================================
  listWatchlistTargets() {
    const rows = db.prepare(`SELECT * FROM watchlist_targets ORDER BY created_at DESC`).all() as any[];
    return rows.map((r) => ({
      id: String(r.id),
      name: String(r.name),
      siteUrl: String(r.site_url),
      sourceType: (["MARKETPLACE", "SPECIALTY_STORE", "PRICE_COMPARISON", "OFFICIAL_BRAND"].includes(String(r.source_type))
        ? String(r.source_type)
        : "GENERAL_STORE") as "MARKETPLACE" | "SPECIALTY_STORE" | "PRICE_COMPARISON" | "OFFICIAL_BRAND" | "GENERAL_STORE",
      scope: (r.scope === "FULL_SITE" ? "FULL_SITE" : "CATEGORIES") as "FULL_SITE" | "CATEGORIES",
      categoryUrls: (() => {
        try {
          const parsed = JSON.parse(r.category_urls_json || "[]");
          return Array.isArray(parsed) ? parsed : [];
        } catch {
          return [];
        }
      })(),
      scheduleMinutes: Math.max(5, Number(r.schedule_minutes || 360)),
      enabled: Number(r.enabled) === 1,
      maxItemsPerScan: Math.max(1, Math.min(40, Number(r.max_items_per_scan || 15))),
      lastRunAt: r.last_run_at || null,
      nextRunAt: r.next_run_at || null,
      lastStatus: (r.last_status || "IDLE") as "IDLE" | "SUCCESS" | "PARTIAL" | "ERROR",
      lastError: r.last_error || null,
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    }));
  },

  getWatchlistTarget(id: string) {
    const row = db.prepare(`SELECT * FROM watchlist_targets WHERE id = ?`).get(id) as any;
    if (!row) return null;
    return {
      id: String(row.id),
      name: String(row.name),
      siteUrl: String(row.site_url),
      sourceType: (["MARKETPLACE", "SPECIALTY_STORE", "PRICE_COMPARISON", "OFFICIAL_BRAND"].includes(String(row.source_type))
        ? String(row.source_type)
        : "GENERAL_STORE") as "MARKETPLACE" | "SPECIALTY_STORE" | "PRICE_COMPARISON" | "OFFICIAL_BRAND" | "GENERAL_STORE",
      scope: (row.scope === "FULL_SITE" ? "FULL_SITE" : "CATEGORIES") as "FULL_SITE" | "CATEGORIES",
      categoryUrls: (() => {
        try {
          const parsed = JSON.parse(row.category_urls_json || "[]");
          return Array.isArray(parsed) ? parsed : [];
        } catch {
          return [];
        }
      })(),
      scheduleMinutes: Math.max(5, Number(row.schedule_minutes || 360)),
      enabled: Number(row.enabled) === 1,
      maxItemsPerScan: Math.max(1, Math.min(40, Number(row.max_items_per_scan || 15))),
      lastRunAt: row.last_run_at || null,
      nextRunAt: row.next_run_at || null,
      lastStatus: (row.last_status || "IDLE") as "IDLE" | "SUCCESS" | "PARTIAL" | "ERROR",
      lastError: row.last_error || null,
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
    };
  },

  saveWatchlistTarget(target: {
    id: string;
    name: string;
    siteUrl: string;
    sourceType?: "MARKETPLACE" | "SPECIALTY_STORE" | "PRICE_COMPARISON" | "OFFICIAL_BRAND" | "GENERAL_STORE";
    scope: "FULL_SITE" | "CATEGORIES";
    categoryUrls: Array<{ id: string; label: string; url: string }>;
    scheduleMinutes: number;
    enabled: boolean;
    maxItemsPerScan: number;
    lastRunAt?: string | null;
    nextRunAt?: string | null;
    lastStatus?: "IDLE" | "SUCCESS" | "PARTIAL" | "ERROR";
    lastError?: string | null;
    createdAt?: string;
    updatedAt?: string;
  }) {
    const now = new Date().toISOString();
    const existing = this.getWatchlistTarget(target.id);
    const createdAt = existing?.createdAt || target.createdAt || now;
    const scheduleMinutes = Math.max(5, Math.min(43200, Math.round(Number(target.scheduleMinutes || 360))));
    const nextRunAt =
      target.nextRunAt !== undefined
        ? target.nextRunAt
        : existing?.nextRunAt ||
          (target.enabled ? new Date(Date.now() + scheduleMinutes * 60_000).toISOString() : null);

    db.prepare(`
      INSERT INTO watchlist_targets (
        id, name, site_url, source_type, scope, category_urls_json, schedule_minutes,
        enabled, max_items_per_scan, last_run_at, next_run_at, last_status, last_error, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        name = excluded.name,
        site_url = excluded.site_url,
        source_type = excluded.source_type,
        scope = excluded.scope,
        category_urls_json = excluded.category_urls_json,
        schedule_minutes = excluded.schedule_minutes,
        enabled = excluded.enabled,
        max_items_per_scan = excluded.max_items_per_scan,
        last_run_at = excluded.last_run_at,
        next_run_at = excluded.next_run_at,
        last_status = excluded.last_status,
        last_error = excluded.last_error,
        updated_at = excluded.updated_at
    `).run(
      target.id,
      target.name,
      target.siteUrl,
      target.sourceType || existing?.sourceType || "GENERAL_STORE",
      target.scope,
      JSON.stringify(target.categoryUrls || []),
      scheduleMinutes,
      target.enabled ? 1 : 0,
      Math.max(1, Math.min(40, Math.round(Number(target.maxItemsPerScan || 15)))),
      target.lastRunAt ?? existing?.lastRunAt ?? null,
      nextRunAt,
      target.lastStatus ?? existing?.lastStatus ?? "IDLE",
      target.lastError !== undefined ? target.lastError : existing?.lastError ?? null,
      createdAt,
      target.updatedAt || now
    );
    return this.getWatchlistTarget(target.id)!;
  },

  deleteWatchlistTarget(id: string) {
    db.prepare(`DELETE FROM watchlist_finding_snapshots WHERE target_id = ?`).run(id);
    db.prepare(`DELETE FROM watchlist_findings WHERE target_id = ?`).run(id);
    db.prepare(`DELETE FROM watchlist_runs WHERE target_id = ?`).run(id);
    const info = db.prepare(`DELETE FROM watchlist_targets WHERE id = ?`).run(id);
    return Number(info.changes || 0) > 0;
  },

  recordWatchlistSnapshot(snapshot: {
    findingId: string;
    productKey: string;
    targetId: string;
    targetName: string;
    sourceTitle: string;
    sourceCategory: string;
    sourceUrl: string;
    sourcePrice: number;
    sourceCurrency?: string;
    sourceRank: number;
    sourceStock?: number | null;
    sourceAvailability?: "IN_STOCK" | "OUT_OF_STOCK" | "UNKNOWN";
    sourceSalesBadge?: string;
    capturedAt?: string;
  }) {
    const capturedAt = snapshot.capturedAt || new Date().toISOString();
    db.prepare(`
      INSERT INTO watchlist_finding_snapshots (
        id, finding_id, product_key, target_id, target_name, source_title,
        source_category, source_url, source_price, source_currency, source_rank, source_stock,
        source_availability, source_sales_badge, captured_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      `wfs_${crypto.randomUUID().slice(0, 16)}`,
      snapshot.findingId,
      String(snapshot.productKey || snapshot.sourceTitle).slice(0, 220),
      snapshot.targetId,
      snapshot.targetName,
      snapshot.sourceTitle,
      snapshot.sourceCategory || "عمومی",
      snapshot.sourceUrl,
      Math.max(0, Math.round(Number(snapshot.sourcePrice || 0) * 100) / 100),
      String(snapshot.sourceCurrency || "UNKNOWN").toUpperCase().slice(0, 8),
      Math.max(0, Math.round(Number(snapshot.sourceRank || 0))),
      snapshot.sourceStock === null || snapshot.sourceStock === undefined
        ? null
        : Math.max(0, Math.round(Number(snapshot.sourceStock))),
      snapshot.sourceAvailability || "UNKNOWN",
      String(snapshot.sourceSalesBadge || "").slice(0, 120),
      capturedAt
    );
  },

  getWatchlistMarketAnalytics(days = 30) {
    const windowDays = Math.max(1, Math.min(365, Math.round(days)));
    const since = new Date(Date.now() - windowDays * 86400_000).toISOString();
    const rows = db.prepare(`
      SELECT product_key, target_id, target_name, source_title, source_category,
        source_url, source_price, source_currency, source_rank, source_stock, source_availability,
        source_sales_badge, captured_at
      FROM watchlist_finding_snapshots
      WHERE captured_at >= ?
      ORDER BY captured_at ASC
      LIMIT 20000
    `).all(since) as any[];

    const groups = new Map<string, any>();
    for (const row of rows) {
      const key = String(row.product_key || row.source_title);
      if (!groups.has(key)) groups.set(key, {
        productKey: key, title: String(row.source_title), category: String(row.source_category || "عمومی"),
        observations: 0, sources: new Map<string, any[]>(), latestCapturedAt: String(row.captured_at),
      });
      const group = groups.get(key);
      group.observations++;
      group.latestCapturedAt = String(row.captured_at);
      const sourceKey = String(row.target_id);
      if (!group.sources.has(sourceKey)) group.sources.set(sourceKey, []);
      group.sources.get(sourceKey).push({
        targetId: sourceKey, targetName: String(row.target_name), sourceUrl: String(row.source_url),
        price: Number(row.source_price || 0), currency: String(row.source_currency || "UNKNOWN"),
        rank: Number(row.source_rank || 0),
        stock: row.source_stock === null ? null : Number(row.source_stock),
        availability: String(row.source_availability || "UNKNOWN"),
        capturedAt: String(row.captured_at), salesBadge: String(row.source_sales_badge || ""),
      });
    }

    const products = Array.from(groups.values()).map((group) => {
      const priceChanges: number[] = [];
      let rankImprovements = 0;
      let comparableSources = 0;
      const latestPricesByCurrency: Record<string, { min: number; max: number }> = {};
      for (const observations of group.sources.values()) {
        if (!observations.length) continue;
        const first = observations[0], last = observations[observations.length - 1];
        if (first.price > 0 && last.price > 0 && first.currency === last.currency) {
          const currency = first.currency || "UNKNOWN";
          const range = latestPricesByCurrency[currency] || { min: last.price, max: last.price };
          range.min = Math.min(range.min, last.price);
          range.max = Math.max(range.max, last.price);
          latestPricesByCurrency[currency] = range;
          if (observations.length > 1) priceChanges.push(((last.price - first.price) / first.price) * 100);
        }
        if (observations.length > 1 && first.rank > 0 && last.rank > 0) {
          comparableSources++;
          if (last.rank < first.rank) rankImprovements++;
        }
      }
      const averagePriceChangePercent = priceChanges.length
        ? Math.round((priceChanges.reduce((sum, value) => sum + value, 0) / priceChanges.length) * 10) / 10
        : null;
      return {
        productKey: group.productKey, title: group.title, category: group.category,
        observations: group.observations, sourcesCount: group.sources.size, latestCapturedAt: group.latestCapturedAt,
        latestPricesByCurrency,
        averagePriceChangePercent, rankImprovements, comparableSources,
        trendSignal: rankImprovements > 0 ? "RANK_IMPROVING" : "NOT_ENOUGH_EVIDENCE",
      };
    });
    const repeatObserved = products.filter((product) => product.observations > 1);
    const risingProducts = repeatObserved
      .filter((product) => product.rankImprovements > 0)
      .sort((a, b) => b.rankImprovements - a.rankImprovements || b.sourcesCount - a.sourcesCount)
      .slice(0, 10);
    return {
      days: windowDays,
      snapshotCount: rows.length,
      trackedProductsCount: products.length,
      repeatObservedCount: repeatObserved.length,
      rankingImprovedCount: repeatObserved.filter((product) => product.rankImprovements > 0).length,
      productsWithPriceHistory: repeatObserved.filter((product) => product.averagePriceChangePercent !== null).length,
      risingProducts,
    };
  },

  listWatchlistFindings(filters?: { targetId?: string; matchStatus?: string; importStatus?: string }) {
    const clauses: string[] = [];
    const params: any[] = [];
    if (filters?.targetId) {
      clauses.push("target_id = ?");
      params.push(filters.targetId);
    }
    if (filters?.matchStatus && filters.matchStatus !== "ALL") {
      clauses.push("match_status = ?");
      params.push(filters.matchStatus);
    }
    if (filters?.importStatus && filters.importStatus !== "ALL") {
      clauses.push("import_status = ?");
      params.push(filters.importStatus);
    }
    const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";
    const rows = db
      .prepare(`SELECT * FROM watchlist_findings ${whereSql} ORDER BY source_rank ASC, discovered_at DESC LIMIT 300`)
      .all(...params) as any[];
    return rows.map((r) => this._mapWatchlistFindingRow(r));
  },

  getWatchlistFinding(id: string) {
    const row = db.prepare(`SELECT * FROM watchlist_findings WHERE id = ?`).get(id) as any;
    return row ? this._mapWatchlistFindingRow(row) : null;
  },

  getWatchlistFindingBySourceUrl(targetId: string, sourceUrl: string) {
    const row = db
      .prepare(`SELECT * FROM watchlist_findings WHERE target_id = ? AND source_url = ? LIMIT 1`)
      .get(targetId, sourceUrl) as any;
    return row ? this._mapWatchlistFindingRow(row) : null;
  },

  _mapWatchlistFindingRow(r: any) {
    return {
      id: String(r.id),
      targetId: String(r.target_id),
      targetName: String(r.target_name),
      sourceUrl: String(r.source_url),
      sourceTitle: String(r.source_title),
      sourceCategory: String(r.source_category || "عمومی"),
      sourcePrice: Number(r.source_price || 0),
      sourceCurrency: String(r.source_currency || "UNKNOWN"),
      sourceImage: String(r.source_image || ""),
      sourceRank: Number(r.source_rank || 1),
      sourceSalesBadge: String(r.source_sales_badge || ""),
      sourceSpecs: (() => {
        try {
          const p = JSON.parse(r.source_specs_json || "[]");
          return Array.isArray(p) ? p : [];
        } catch {
          return [];
        }
      })(),
      matchStatus: (r.match_status || "NO_SUPPLIER") as "EXACT_SUPPLIER" | "SIMILAR_SUPPLIER" | "NO_SUPPLIER",
      matchedSuppliers: (() => {
        try {
          const p = JSON.parse(r.matched_suppliers_json || "[]");
          return Array.isArray(p) ? p : [];
        } catch {
          return [];
        }
      })(),
      supplierCount: Number(r.supplier_count || 0),
      bestSupplierCost: Number(r.best_supplier_cost || 0),
      totalSupplierStock: Number(r.total_supplier_stock || 0),
      importStatus: (r.import_status || "PENDING") as
        | "PENDING"
        | "IMPORTED_IN_STOCK"
        | "IMPORTED_COMING_SOON"
        | "PUBLISHED_IN_STOCK"
        | "PUBLISHED_COMING_SOON"
        | "DISMISSED",
      importedProductId: r.imported_product_id || null,
      rewrittenDraft: (() => {
        try {
          return r.rewritten_draft_json ? JSON.parse(r.rewritten_draft_json) : null;
        } catch {
          return null;
        }
      })(),
      discoveredAt: String(r.discovered_at),
      updatedAt: String(r.updated_at),
    };
  },

  upsertWatchlistFinding(finding: {
    id: string;
    targetId: string;
    targetName: string;
    sourceUrl: string;
    sourceTitle: string;
    sourceCategory: string;
    sourcePrice: number;
    sourceCurrency?: string;
    sourceImage: string;
    sourceRank: number;
    sourceSalesBadge: string;
    sourceSpecs: string[];
    matchStatus: "EXACT_SUPPLIER" | "SIMILAR_SUPPLIER" | "NO_SUPPLIER";
    matchedSuppliers: any[];
    supplierCount: number;
    bestSupplierCost: number;
    totalSupplierStock: number;
    importStatus?: "PENDING" | "IMPORTED_IN_STOCK" | "IMPORTED_COMING_SOON" | "PUBLISHED_IN_STOCK" | "PUBLISHED_COMING_SOON" | "DISMISSED";
    importedProductId?: string | null;
    rewrittenDraft?: any | null;
  }) {
    const now = new Date().toISOString();
    const existing = this.getWatchlistFinding(finding.id) || this.getWatchlistFindingBySourceUrl(finding.targetId, finding.sourceUrl);
    const id = existing?.id || finding.id;
    const importStatus = finding.importStatus ?? existing?.importStatus ?? "PENDING";
    const importedProductId = finding.importedProductId !== undefined ? finding.importedProductId : existing?.importedProductId ?? null;
    const rewrittenDraft = finding.rewrittenDraft !== undefined ? finding.rewrittenDraft : existing?.rewrittenDraft ?? null;

    db.prepare(`
      INSERT INTO watchlist_findings (
        id, target_id, target_name, source_url, source_title, source_category,
        source_price, source_currency, source_image, source_rank, source_sales_badge, source_specs_json,
        match_status, matched_suppliers_json, supplier_count, best_supplier_cost, total_supplier_stock,
        import_status, imported_product_id, rewritten_draft_json, discovered_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        target_name = excluded.target_name,
        source_title = excluded.source_title,
        source_category = excluded.source_category,
        source_price = excluded.source_price,
        source_currency = excluded.source_currency,
        source_image = excluded.source_image,
        source_rank = excluded.source_rank,
        source_sales_badge = excluded.source_sales_badge,
        source_specs_json = excluded.source_specs_json,
        match_status = excluded.match_status,
        matched_suppliers_json = excluded.matched_suppliers_json,
        supplier_count = excluded.supplier_count,
        best_supplier_cost = excluded.best_supplier_cost,
        total_supplier_stock = excluded.total_supplier_stock,
        import_status = excluded.import_status,
        imported_product_id = excluded.imported_product_id,
        rewritten_draft_json = excluded.rewritten_draft_json,
        updated_at = excluded.updated_at
    `).run(
      id,
      finding.targetId,
      finding.targetName,
      finding.sourceUrl,
      finding.sourceTitle,
      finding.sourceCategory || "عمومی",
      Math.max(0, Math.round(Number(finding.sourcePrice || 0) * 100) / 100),
      String(finding.sourceCurrency || existing?.sourceCurrency || "UNKNOWN").toUpperCase().slice(0, 8),
      finding.sourceImage || "",
      Math.max(1, Math.round(Number(finding.sourceRank || 1))),
      finding.sourceSalesBadge || "",
      JSON.stringify(finding.sourceSpecs || []),
      finding.matchStatus,
      JSON.stringify(finding.matchedSuppliers || []),
      Math.max(0, Math.round(Number(finding.supplierCount || 0))),
      Math.max(0, Math.round(Number(finding.bestSupplierCost || 0))),
      Math.max(0, Math.round(Number(finding.totalSupplierStock || 0))),
      importStatus,
      importedProductId,
      rewrittenDraft ? JSON.stringify(rewrittenDraft) : null,
      existing?.discoveredAt || now,
      now
    );
    return this.getWatchlistFinding(id)!;
  },

  recordWatchlistRun(run: {
    id: string;
    targetId: string;
    targetName: string;
    triggerType: "MANUAL" | "SCHEDULED" | "PASTE_IMPORT";
    status: "SUCCESS" | "PARTIAL" | "ERROR";
    scannedUrls: string[];
    foundCount: number;
    exactMatchCount: number;
    similarMatchCount: number;
    noSupplierCount: number;
    errorMessage?: string | null;
    startedAt: string;
    finishedAt: string;
  }) {
    db.prepare(`
      INSERT INTO watchlist_runs (
        id, target_id, target_name, trigger_type, status, scanned_urls_json,
        found_count, exact_match_count, similar_match_count, no_supplier_count,
        error_message, started_at, finished_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      run.id,
      run.targetId,
      run.targetName,
      run.triggerType,
      run.status,
      JSON.stringify(run.scannedUrls || []),
      run.foundCount,
      run.exactMatchCount,
      run.similarMatchCount,
      run.noSupplierCount,
      run.errorMessage ?? null,
      run.startedAt,
      run.finishedAt
    );
  },

  listWatchlistRuns(limit = 30) {
    const rows = db
      .prepare(`SELECT * FROM watchlist_runs ORDER BY started_at DESC LIMIT ?`)
      .all(Math.max(1, Math.min(100, limit))) as any[];
    return rows.map((r) => ({
      id: String(r.id),
      targetId: String(r.target_id),
      targetName: String(r.target_name),
      triggerType: (r.trigger_type || "MANUAL") as "MANUAL" | "SCHEDULED" | "PASTE_IMPORT",
      status: (r.status || "SUCCESS") as "SUCCESS" | "PARTIAL" | "ERROR",
      scannedUrls: (() => {
        try {
          const p = JSON.parse(r.scanned_urls_json || "[]");
          return Array.isArray(p) ? p : [];
        } catch {
          return [];
        }
      })(),
      foundCount: Number(r.found_count || 0),
      exactMatchCount: Number(r.exact_match_count || 0),
      similarMatchCount: Number(r.similar_match_count || 0),
      noSupplierCount: Number(r.no_supplier_count || 0),
      errorMessage: r.error_message || null,
      startedAt: String(r.started_at),
      finishedAt: String(r.finished_at),
    }));
  },

  createProductStockAlert(input: { productId: string; productTitle: string; contact: string; note?: string }) {
    const id = `psa_${crypto.randomUUID().slice(0, 12)}`;
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO product_stock_alerts (id, product_id, product_title, contact, note, status, created_at)
      VALUES (?, ?, ?, ?, ?, 'WAITING', ?)
    `).run(id, input.productId, input.productTitle, input.contact, input.note || "", now);
    return { id, productId: input.productId, productTitle: input.productTitle, contact: input.contact, createdAt: now };
  },

  updateProductStockAlertStatus(id: string, status: string) {
    const allowed = new Set(["WAITING", "NOTIFIED", "MANUAL_REQUIRED", "FAILED"]);
    if (!allowed.has(status)) throw new Error("Invalid stock alert status");
    const result = db.prepare("UPDATE product_stock_alerts SET status = ? WHERE id = ?").run(status, id);
    return Number(result.changes || 0) > 0;
  },

  listProductStockAlerts(productId?: string) {
    const rows = productId
      ? (db.prepare(`SELECT * FROM product_stock_alerts WHERE product_id = ? ORDER BY created_at DESC LIMIT 200`).all(productId) as any[])
      : (db.prepare(`SELECT * FROM product_stock_alerts ORDER BY created_at DESC LIMIT 200`).all() as any[]);
    return rows.map((r) => ({
      id: String(r.id),
      productId: String(r.product_id),
      productTitle: String(r.product_title),
      contact: String(r.contact),
      note: String(r.note || ""),
      status: String(r.status || "WAITING"),
      createdAt: String(r.created_at),
    }));
  },
};

// Export durable background processors and services
export const outboxProcessor = new OutboxProcessor(() => db);
outboxProcessor.setNotificationHook(async (params) => {
  const { dispatchHybridNotification } = await import("./services/hybridOperationsService");
  return dispatchHybridNotification(params);
});
export const paymentStateMachine = new PaymentStateMachine(() => db);

// Automatically start outbox worker if not in test runner
if (process.env.NODE_ENV !== "test") {
  outboxProcessor.start(1500);
}
