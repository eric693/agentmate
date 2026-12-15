export interface User {
  id: string;
  email: string;
  name: string;
  phone?: string | null;
  storeName?: string | null;
  role: 'ADMIN' | 'STAFF';
  permissions: string[];
  ownerId?: string | null;
  active?: boolean;
  lastLoginAt?: string | null;
}

export type DealType = 'SALE' | 'RENT';
export type ListingStatus = 'DEVELOPING' | 'ACTIVE' | 'NEGOTIATING' | 'CLOSED' | 'WITHDRAWN' | 'EXPIRED';

export interface Owner {
  id: string;
  name: string;
  phone: string;
  phone2?: string | null;
  lineId?: string | null;
  idNo?: string | null;
  address?: string | null;
  city?: string | null;
  district?: string | null;
  note?: string | null;
  /** 同電話的客戶（同時也是買方／租方） */
  asClient?: { id: string; dealType: DealType; status: string; mine: boolean } | null;
  listings?: { id: string; code: string; title: string; status: ListingStatus; dealType: DealType; mandateEnd: string | null }[];
}

export interface Listing {
  id: string;
  code: string;
  dealType: DealType;
  propertyType: string;
  status: ListingStatus;
  title: string;
  city: string;
  district: string;
  address: string;
  addressPublic?: string | null;
  community?: string | null;
  price?: string | number | null;
  floorPrice?: string | number | null;
  managementFee?: number | null;
  landPing?: string | number | null;
  buildingPing?: string | number | null;
  mainPing?: string | number | null;
  rooms?: number | null;
  livingRooms?: number | null;
  bathrooms?: number | null;
  floor?: string | null;
  totalFloors?: number | null;
  builtYear?: number | null;
  parking?: string | null;
  orientation?: string | null;
  features: string[];
  description?: string | null;
  photos: string[];
  sourceUrl?: string | null;
  mandateType?: 'EXCLUSIVE' | 'GENERAL' | null;
  mandateStart?: string | null;
  mandateEnd?: string | null;
  sellerFeeRate?: string | number | null;
  buyerFeeRate?: string | number | null;
  keyStatus: 'NONE' | 'IN_STORE' | 'OUT' | 'CODE_LOCK';
  keyNote?: string | null;
  published: boolean;
  ownerId?: string | null;
  agentId?: string | null;
  owner?: { id: string; name: string; phone: string } | null;
  agent?: { id: string; name: string; phone?: string | null } | null;
  updatedAt: string;
  _count?: { showings: number; offers: number };
}

export interface Client {
  id: string;
  name: string;
  phone: string;
  lineId?: string | null;
  idNo?: string | null;
  address?: string | null;
  city?: string | null;
  district?: string | null;
  guarantorName?: string | null;
  guarantorPhone?: string | null;
  guarantorIdNo?: string | null;
  source?: string | null;
  dealType: DealType;
  grade: 'A' | 'B' | 'C';
  status: 'ACTIVE' | 'CLOSED' | 'LOST';
  cities: string[];
  districts: string[];
  propertyTypes: string[];
  budgetMin?: string | number | null;
  budgetMax?: string | number | null;
  pingMin?: string | number | null;
  pingMax?: string | number | null;
  roomsMin?: number | null;
  needParking: boolean;
  maxAge?: number | null;
  requirement?: string | null;
  note?: string | null;
  agentId?: string | null;
  agent?: { id: string; name: string } | null;
  lastContactAt?: string | null;
  nextFollowUpAt?: string | null;
  _count?: { showings: number };
}

export interface TeamMember {
  id: string;
  name: string;
  role: 'ADMIN' | 'STAFF';
}

/** 追蹤／洽談紀錄（客戶、物件、帶看三邊共用） */
export interface Note {
  id: string;
  clientId?: string | null;
  listingId?: string | null;
  showingId?: string | null;
  userId?: string | null;
  method?: string | null;
  content: string;
  nextAt?: string | null;
  createdAt: string;
  user?: { name: string } | null;
  client?: { id: string; name: string } | null;
  listing?: { id: string; code: string; title: string } | null;
  showing?: { id: string; scheduledAt: string } | null;
}
