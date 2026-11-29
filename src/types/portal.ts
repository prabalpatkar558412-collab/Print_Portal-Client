export type Role = "retailer" | "distributor" | "admin";
export type AccountStatus = "active" | "pending" | "suspended";
export type RequestStatus =
  | "created"
  | "reserved"
  | "processing"
  | "pending"
  | "success"
  | "failed"
  | "refunded"
  | "cancelled"
  | "manual_review";
export interface Row {
  id: string;
  created_at: string;
  [key: string]: unknown;
}
export interface Profile extends Row {
  full_name: string;
  shop_name: string;
  email: string;
  mobile: string;
  state: string;
  district: string;
  pin_code: string;
  role: Role;
  status: AccountStatus;
}
export interface InputField {
  name: string;
  label: string;
  placeholder: string;
  required: boolean;
  type?: string;
  options?: string[];
  pattern?: string;
}
export interface Service extends Row {
  code: string;
  name: string;
  description: string;
  category: string;
  icon: string;
  price: number;
  distributor_price: number;
  provider_cost: number;
  enabled: boolean;
  maintenance: boolean;
  sort_order: number;
  provider_id: string | null;
  input_schema: InputField[];
  requires_consent: boolean;
  requires_verification: boolean;
}
export interface Wallet extends Row {
  user_id: string;
  available: number;
  reserved: number;
}
export interface ServiceRequest extends Row {
  user_id: string;
  service_id: string;
  service_name: string;
  status: RequestStatus;
  amount: number;
  provider_cost: number;
  commission: number;
  masked_reference: string;
  idempotency_key: string;
  payload_hash: string;
  provider_reference: string | null;
  updated_at: string;
  consent_id: string;
  demo: boolean;
}
export interface PaymentOrder extends Row {
  user_id: string;
  amount: number;
  status: "created" | "paid" | "failed";
  provider: string;
  provider_order_id: string;
  idempotency_key: string;
}
export interface Ticket extends Row {
  user_id: string;
  subject: string;
  category: string;
  description: string;
  status: string;
  transaction_id: string | null;
}
export interface Announcement extends Row {
  title: string;
  body: string;
  enabled: boolean;
  tone: string;
}
export interface Provider extends Row {
  name: string;
  code: string;
  enabled: boolean;
  mode: string;
  priority: number;
  timeout_ms: number;
  status: string;
  credential_reference: string;
}
export interface DashboardData {
  profile: Profile;
  mode: "demo" | "supabase";
  wallet: Wallet;
  wallets: Wallet[];
  services: Service[];
  requests: ServiceRequest[];
  payments: PaymentOrder[];
  ledger: Row[];
  announcements: Announcement[];
  tickets: Ticket[];
  messages: Row[];
  notifications: Row[];
  users: Profile[];
  assignments: Row[];
  providers: Provider[];
  commissions: Row[];
  audits: Row[];
  settings: Record<string, unknown>;
  reconciliation: {
    balanced: boolean;
    ledgerTotal: number;
    walletLiability: number;
    paymentTotal: number;
    walletMismatches: number;
    paymentMismatches: number;
    unbalancedJournals: number;
    staleRequests: number;
  };
}
export const TABLES = [
  "profiles",
  "user_roles",
  "retailer_profiles",
  "distributor_profiles",
  "distributor_retailers",
  "services",
  "service_categories",
  "service_pricing",
  "api_providers",
  "provider_service_mappings",
  "service_requests",
  "service_transactions",
  "wallets",
  "wallet_accounts",
  "wallet_ledger_entries",
  "wallet_reservations",
  "payment_orders",
  "payment_events",
  "refunds",
  "commissions",
  "document_files",
  "customer_authorizations",
  "announcements",
  "notifications",
  "support_tickets",
  "support_messages",
  "audit_logs",
  "application_settings",
  "webhook_events",
  "idempotency_keys",
  "auth_credentials",
  "sessions",
  "rate_limits",
] as const;
export type Table = (typeof TABLES)[number];
