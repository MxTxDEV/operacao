-- CreateEnum
CREATE TYPE "Role" AS ENUM ('ADMIN', 'MANAGER', 'OPERATOR', 'FINANCE', 'CLIENT');

-- CreateEnum
CREATE TYPE "MembershipStatus" AS ENUM ('ACTIVE', 'REMOVED');

-- CreateEnum
CREATE TYPE "Unit" AS ENUM ('HOUR', 'DAY', 'M3', 'TRIP', 'UNIT');

-- CreateEnum
CREATE TYPE "EquipmentStatus" AS ENUM ('ACTIVE', 'MAINTENANCE', 'INACTIVE');

-- CreateEnum
CREATE TYPE "ContractStatus" AS ENUM ('ACTIVE', 'SUSPENDED', 'CLOSED');

-- CreateEnum
CREATE TYPE "SiteRole" AS ENUM ('OPERATOR', 'MANAGER');

-- CreateEnum
CREATE TYPE "EntryStatus" AS ENUM ('DRAFT', 'SUBMITTED', 'APPROVED', 'RETURNED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "ReviewDecision" AS ENUM ('APPROVED', 'RETURNED', 'CANCELLED', 'REOPENED');

-- CreateEnum
CREATE TYPE "MeasurementStatus" AS ENUM ('DRAFT', 'CLOSED', 'PUBLISHED', 'SUPERSEDED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "AcceptanceStatus" AS ENUM ('PENDING', 'ACCEPTED', 'REJECTED');

-- CreateEnum
CREATE TYPE "ExportStatus" AS ENUM ('NOT_EXPORTED', 'EXPORTED');

-- CreateEnum
CREATE TYPE "AttachmentKind" AS ENUM ('EVIDENCE_PHOTO', 'ACCEPTANCE_EVIDENCE');

-- CreateEnum
CREATE TYPE "AttachmentStatus" AS ENUM ('PENDING', 'READY');

-- CreateTable
CREATE TABLE "user" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "emailVerified" BOOLEAN NOT NULL DEFAULT false,
    "image" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "user_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "session" (
    "id" TEXT NOT NULL,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "token" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "userId" TEXT NOT NULL,

    CONSTRAINT "session_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "account" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "providerId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "accessToken" TEXT,
    "refreshToken" TEXT,
    "idToken" TEXT,
    "accessTokenExpiresAt" TIMESTAMPTZ(3),
    "refreshTokenExpiresAt" TIMESTAMPTZ(3),
    "scope" TEXT,
    "password" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "account_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "verification" (
    "id" TEXT NOT NULL,
    "identifier" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "verification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rate_limit" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "count" INTEGER NOT NULL,
    "lastRequest" BIGINT NOT NULL,

    CONSTRAINT "rate_limit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "app_rate_limit" (
    "key" TEXT NOT NULL,
    "count" INTEGER NOT NULL,
    "windowStart" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "app_rate_limit_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "organization" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "legalName" TEXT,
    "taxId" TEXT,
    "timezone" TEXT NOT NULL DEFAULT 'America/Sao_Paulo',
    "brandColor" TEXT NOT NULL DEFAULT '#b45309',
    "lateSubmissionDays" INTEGER NOT NULL DEFAULT 2,
    "measurementSeq" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "organization_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "membership" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "role" "Role" NOT NULL,
    "status" "MembershipStatus" NOT NULL DEFAULT 'ACTIVE',
    "customerId" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "removedAt" TIMESTAMPTZ(3),
    "removedById" TEXT,

    CONSTRAINT "membership_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "client_contract_grant" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "membershipId" TEXT NOT NULL,
    "contractId" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdById" TEXT NOT NULL,

    CONSTRAINT "client_contract_grant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "invite" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "role" "Role" NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "contractIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "usedAt" TIMESTAMPTZ(3),
    "usedByUserId" TEXT,
    "revokedAt" TIMESTAMPTZ(3),
    "invitedById" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "invite_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customer" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "taxId" TEXT,
    "contactName" TEXT,
    "contactEmail" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "customer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "contract" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "startDate" DATE NOT NULL,
    "endDate" DATE,
    "status" "ContractStatus" NOT NULL DEFAULT 'ACTIVE',
    "notes" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "contract_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "job_site" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "contractId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "address" TEXT,
    "city" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "job_site_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "contract_item" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "contractId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "unit" "Unit" NOT NULL,
    "requiresPhoto" BOOLEAN NOT NULL DEFAULT false,
    "requiresEquipment" BOOLEAN NOT NULL DEFAULT false,
    "equipmentCategory" TEXT,
    "franchiseQuantity" DECIMAL(14,4),
    "maxQuantityPerEntry" DECIMAL(14,4),
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "contract_item_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rate_version" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "contractItemId" TEXT NOT NULL,
    "rateCents" INTEGER NOT NULL,
    "validFrom" DATE NOT NULL,
    "validTo" DATE,
    "note" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "rate_version_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "equipment" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "identifier" TEXT,
    "status" "EquipmentStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "equipment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "job_assignment" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "jobSiteId" TEXT NOT NULL,
    "membershipId" TEXT NOT NULL,
    "siteRole" "SiteRole" NOT NULL,
    "startDate" DATE NOT NULL,
    "endDate" DATE,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "job_assignment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "field_entry" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "jobSiteId" TEXT NOT NULL,
    "contractId" TEXT NOT NULL,
    "contractItemId" TEXT NOT NULL,
    "equipmentId" TEXT,
    "operatorMembershipId" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "status" "EntryStatus" NOT NULL DEFAULT 'DRAFT',
    "currentVersion" INTEGER NOT NULL DEFAULT 1,
    "rowVersion" INTEGER NOT NULL DEFAULT 0,
    "clientRequestId" TEXT,
    "workDate" DATE NOT NULL,
    "startAt" TIMESTAMPTZ(3),
    "endAt" TIMESTAMPTZ(3),
    "billableMinutes" INTEGER,
    "quantity" DECIMAL(14,4),
    "flags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "cancelReason" TEXT,
    "submittedAt" TIMESTAMPTZ(3),
    "firstSubmittedAt" TIMESTAMPTZ(3),
    "approvedAt" TIMESTAMPTZ(3),
    "approvedById" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "field_entry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "field_entry_version" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "fieldEntryId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "workDate" DATE NOT NULL,
    "contractItemId" TEXT NOT NULL,
    "equipmentId" TEXT,
    "startAt" TIMESTAMPTZ(3),
    "endAt" TIMESTAMPTZ(3),
    "breakMinutes" INTEGER,
    "billableMinutes" INTEGER,
    "quantity" DECIMAL(14,4),
    "hourmeterStart" DECIMAL(12,1),
    "hourmeterEnd" DECIMAL(12,1),
    "notes" TEXT,
    "flags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "frozen" BOOLEAN NOT NULL DEFAULT false,
    "submittedAt" TIMESTAMPTZ(3),
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "field_entry_version_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "attachment" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "kind" "AttachmentKind" NOT NULL,
    "fieldEntryId" TEXT,
    "measurementId" TEXT,
    "storageKey" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "sha256" TEXT NOT NULL,
    "width" INTEGER,
    "height" INTEGER,
    "originalName" TEXT NOT NULL,
    "status" "AttachmentStatus" NOT NULL DEFAULT 'PENDING',
    "addedInVersion" INTEGER,
    "removedInVersion" INTEGER,
    "uploadedById" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "attachment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "review" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "fieldEntryId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "decision" "ReviewDecision" NOT NULL,
    "comment" TEXT,
    "actorId" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "review_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "measurement" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "contractId" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "supersedesId" TEXT,
    "periodStart" DATE NOT NULL,
    "periodEnd" DATE NOT NULL,
    "status" "MeasurementStatus" NOT NULL DEFAULT 'DRAFT',
    "acceptanceStatus" "AcceptanceStatus" NOT NULL DEFAULT 'PENDING',
    "exportStatus" "ExportStatus" NOT NULL DEFAULT 'NOT_EXPORTED',
    "totalCents" BIGINT NOT NULL DEFAULT 0,
    "notes" TEXT,
    "snapshot" JSONB,
    "rowVersion" INTEGER NOT NULL DEFAULT 0,
    "createdById" TEXT NOT NULL,
    "closedAt" TIMESTAMPTZ(3),
    "closedById" TEXT,
    "publishedAt" TIMESTAMPTZ(3),
    "publishedById" TEXT,
    "exportedAt" TIMESTAMPTZ(3),
    "exportedById" TEXT,
    "cancelledAt" TIMESTAMPTZ(3),
    "cancelledById" TEXT,
    "cancelReason" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "measurement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "measurement_line" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "measurementId" TEXT NOT NULL,
    "contractItemId" TEXT NOT NULL,
    "itemCode" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "unit" "Unit" NOT NULL,
    "rateVersionId" TEXT NOT NULL,
    "rateCents" INTEGER NOT NULL,
    "measuredMinutes" INTEGER,
    "measuredQuantity" DECIMAL(14,4) NOT NULL,
    "billedQuantity" DECIMAL(14,4) NOT NULL,
    "franchiseApplied" BOOLEAN NOT NULL DEFAULT false,
    "amountCents" BIGINT NOT NULL,
    "entryCount" INTEGER NOT NULL,
    "sortOrder" INTEGER NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "measurement_line_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "measurement_allocation" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "measurementId" TEXT NOT NULL,
    "measurementLineId" TEXT NOT NULL,
    "fieldEntryId" TEXT NOT NULL,
    "fieldEntryVersionId" TEXT NOT NULL,
    "entryVersion" INTEGER NOT NULL,
    "minutes" INTEGER,
    "quantity" DECIMAL(14,4) NOT NULL,
    "releasedAt" TIMESTAMPTZ(3),
    "releasedReason" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "measurement_allocation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "measurement_exclusion" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "measurementId" TEXT NOT NULL,
    "fieldEntryId" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "measurement_exclusion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "client_acceptance" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "measurementId" TEXT NOT NULL,
    "decision" "AcceptanceStatus" NOT NULL,
    "responsibleName" TEXT NOT NULL,
    "responsibleRole" TEXT,
    "decidedOn" DATE NOT NULL,
    "notes" TEXT,
    "evidenceAttachmentId" TEXT,
    "viaPortal" BOOLEAN NOT NULL DEFAULT false,
    "recordedById" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "client_acceptance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_event" (
    "id" TEXT NOT NULL,
    "orgId" TEXT,
    "actorUserId" TEXT,
    "action" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT,
    "data" JSONB,
    "requestId" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_event_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "user_email_key" ON "user"("email");

-- CreateIndex
CREATE UNIQUE INDEX "session_token_key" ON "session"("token");

-- CreateIndex
CREATE INDEX "session_userId_idx" ON "session"("userId");

-- CreateIndex
CREATE INDEX "account_userId_idx" ON "account"("userId");

-- CreateIndex
CREATE INDEX "verification_identifier_idx" ON "verification"("identifier");

-- CreateIndex
CREATE UNIQUE INDEX "rate_limit_key_key" ON "rate_limit"("key");

-- CreateIndex
CREATE UNIQUE INDEX "organization_slug_key" ON "organization"("slug");

-- CreateIndex
CREATE INDEX "membership_userId_status_idx" ON "membership"("userId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "membership_orgId_userId_key" ON "membership"("orgId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "membership_orgId_id_key" ON "membership"("orgId", "id");

-- CreateIndex
CREATE INDEX "client_contract_grant_orgId_contractId_idx" ON "client_contract_grant"("orgId", "contractId");

-- CreateIndex
CREATE UNIQUE INDEX "client_contract_grant_membershipId_contractId_key" ON "client_contract_grant"("membershipId", "contractId");

-- CreateIndex
CREATE UNIQUE INDEX "invite_tokenHash_key" ON "invite"("tokenHash");

-- CreateIndex
CREATE INDEX "invite_orgId_createdAt_idx" ON "invite"("orgId", "createdAt");

-- CreateIndex
CREATE INDEX "invite_orgId_email_idx" ON "invite"("orgId", "email");

-- CreateIndex
CREATE INDEX "customer_orgId_active_name_idx" ON "customer"("orgId", "active", "name");

-- CreateIndex
CREATE UNIQUE INDEX "customer_orgId_id_key" ON "customer"("orgId", "id");

-- CreateIndex
CREATE INDEX "contract_orgId_status_idx" ON "contract"("orgId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "contract_orgId_id_key" ON "contract"("orgId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "contract_orgId_code_key" ON "contract"("orgId", "code");

-- CreateIndex
CREATE INDEX "job_site_orgId_active_name_idx" ON "job_site"("orgId", "active", "name");

-- CreateIndex
CREATE INDEX "job_site_orgId_contractId_idx" ON "job_site"("orgId", "contractId");

-- CreateIndex
CREATE UNIQUE INDEX "job_site_orgId_id_key" ON "job_site"("orgId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "job_site_orgId_code_key" ON "job_site"("orgId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "contract_item_orgId_id_key" ON "contract_item"("orgId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "contract_item_orgId_contractId_code_key" ON "contract_item"("orgId", "contractId", "code");

-- CreateIndex
CREATE INDEX "rate_version_orgId_contractItemId_validFrom_idx" ON "rate_version"("orgId", "contractItemId", "validFrom");

-- CreateIndex
CREATE UNIQUE INDEX "rate_version_orgId_id_key" ON "rate_version"("orgId", "id");

-- CreateIndex
CREATE INDEX "equipment_orgId_status_name_idx" ON "equipment"("orgId", "status", "name");

-- CreateIndex
CREATE UNIQUE INDEX "equipment_orgId_id_key" ON "equipment"("orgId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "equipment_orgId_code_key" ON "equipment"("orgId", "code");

-- CreateIndex
CREATE INDEX "job_assignment_orgId_membershipId_active_idx" ON "job_assignment"("orgId", "membershipId", "active");

-- CreateIndex
CREATE INDEX "job_assignment_orgId_jobSiteId_active_idx" ON "job_assignment"("orgId", "jobSiteId", "active");

-- CreateIndex
CREATE INDEX "field_entry_orgId_status_workDate_idx" ON "field_entry"("orgId", "status", "workDate");

-- CreateIndex
CREATE INDEX "field_entry_orgId_jobSiteId_workDate_idx" ON "field_entry"("orgId", "jobSiteId", "workDate");

-- CreateIndex
CREATE INDEX "field_entry_orgId_contractId_status_workDate_idx" ON "field_entry"("orgId", "contractId", "status", "workDate");

-- CreateIndex
CREATE INDEX "field_entry_orgId_operatorMembershipId_workDate_idx" ON "field_entry"("orgId", "operatorMembershipId", "workDate");

-- CreateIndex
CREATE INDEX "field_entry_orgId_equipmentId_workDate_idx" ON "field_entry"("orgId", "equipmentId", "workDate");

-- CreateIndex
CREATE UNIQUE INDEX "field_entry_orgId_id_key" ON "field_entry"("orgId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "field_entry_orgId_clientRequestId_key" ON "field_entry"("orgId", "clientRequestId");

-- CreateIndex
CREATE UNIQUE INDEX "field_entry_version_fieldEntryId_version_key" ON "field_entry_version"("fieldEntryId", "version");

-- CreateIndex
CREATE UNIQUE INDEX "field_entry_version_orgId_id_key" ON "field_entry_version"("orgId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "attachment_storageKey_key" ON "attachment"("storageKey");

-- CreateIndex
CREATE INDEX "attachment_orgId_fieldEntryId_idx" ON "attachment"("orgId", "fieldEntryId");

-- CreateIndex
CREATE INDEX "attachment_orgId_measurementId_idx" ON "attachment"("orgId", "measurementId");

-- CreateIndex
CREATE INDEX "attachment_status_createdAt_idx" ON "attachment"("status", "createdAt");

-- CreateIndex
CREATE INDEX "review_orgId_fieldEntryId_createdAt_idx" ON "review"("orgId", "fieldEntryId", "createdAt");

-- CreateIndex
CREATE INDEX "review_orgId_decision_createdAt_idx" ON "review"("orgId", "decision", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "measurement_supersedesId_key" ON "measurement"("supersedesId");

-- CreateIndex
CREATE INDEX "measurement_orgId_contractId_periodStart_idx" ON "measurement"("orgId", "contractId", "periodStart");

-- CreateIndex
CREATE INDEX "measurement_orgId_status_acceptanceStatus_idx" ON "measurement"("orgId", "status", "acceptanceStatus");

-- CreateIndex
CREATE UNIQUE INDEX "measurement_orgId_id_key" ON "measurement"("orgId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "measurement_orgId_number_version_key" ON "measurement"("orgId", "number", "version");

-- CreateIndex
CREATE INDEX "measurement_line_orgId_measurementId_idx" ON "measurement_line"("orgId", "measurementId");

-- CreateIndex
CREATE UNIQUE INDEX "measurement_line_orgId_id_key" ON "measurement_line"("orgId", "id");

-- CreateIndex
CREATE INDEX "measurement_allocation_orgId_measurementId_idx" ON "measurement_allocation"("orgId", "measurementId");

-- CreateIndex
CREATE INDEX "measurement_allocation_orgId_fieldEntryId_idx" ON "measurement_allocation"("orgId", "fieldEntryId");

-- CreateIndex
CREATE UNIQUE INDEX "measurement_exclusion_measurementId_fieldEntryId_key" ON "measurement_exclusion"("measurementId", "fieldEntryId");

-- CreateIndex
CREATE INDEX "client_acceptance_orgId_measurementId_idx" ON "client_acceptance"("orgId", "measurementId");

-- CreateIndex
CREATE INDEX "audit_event_orgId_createdAt_idx" ON "audit_event"("orgId", "createdAt");

-- CreateIndex
CREATE INDEX "audit_event_orgId_entityType_entityId_idx" ON "audit_event"("orgId", "entityType", "entityId");

-- AddForeignKey
ALTER TABLE "session" ADD CONSTRAINT "session_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "account" ADD CONSTRAINT "account_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "membership" ADD CONSTRAINT "membership_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "membership" ADD CONSTRAINT "membership_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "client_contract_grant" ADD CONSTRAINT "client_contract_grant_orgId_membershipId_fkey" FOREIGN KEY ("orgId", "membershipId") REFERENCES "membership"("orgId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "client_contract_grant" ADD CONSTRAINT "client_contract_grant_orgId_contractId_fkey" FOREIGN KEY ("orgId", "contractId") REFERENCES "contract"("orgId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invite" ADD CONSTRAINT "invite_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer" ADD CONSTRAINT "customer_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contract" ADD CONSTRAINT "contract_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contract" ADD CONSTRAINT "contract_orgId_customerId_fkey" FOREIGN KEY ("orgId", "customerId") REFERENCES "customer"("orgId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_site" ADD CONSTRAINT "job_site_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_site" ADD CONSTRAINT "job_site_orgId_customerId_fkey" FOREIGN KEY ("orgId", "customerId") REFERENCES "customer"("orgId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_site" ADD CONSTRAINT "job_site_orgId_contractId_fkey" FOREIGN KEY ("orgId", "contractId") REFERENCES "contract"("orgId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contract_item" ADD CONSTRAINT "contract_item_orgId_contractId_fkey" FOREIGN KEY ("orgId", "contractId") REFERENCES "contract"("orgId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rate_version" ADD CONSTRAINT "rate_version_orgId_contractItemId_fkey" FOREIGN KEY ("orgId", "contractItemId") REFERENCES "contract_item"("orgId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "equipment" ADD CONSTRAINT "equipment_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_assignment" ADD CONSTRAINT "job_assignment_orgId_jobSiteId_fkey" FOREIGN KEY ("orgId", "jobSiteId") REFERENCES "job_site"("orgId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_assignment" ADD CONSTRAINT "job_assignment_orgId_membershipId_fkey" FOREIGN KEY ("orgId", "membershipId") REFERENCES "membership"("orgId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "field_entry" ADD CONSTRAINT "field_entry_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "field_entry" ADD CONSTRAINT "field_entry_orgId_jobSiteId_fkey" FOREIGN KEY ("orgId", "jobSiteId") REFERENCES "job_site"("orgId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "field_entry" ADD CONSTRAINT "field_entry_orgId_contractId_fkey" FOREIGN KEY ("orgId", "contractId") REFERENCES "contract"("orgId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "field_entry" ADD CONSTRAINT "field_entry_orgId_contractItemId_fkey" FOREIGN KEY ("orgId", "contractItemId") REFERENCES "contract_item"("orgId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "field_entry" ADD CONSTRAINT "field_entry_equipmentId_fkey" FOREIGN KEY ("equipmentId") REFERENCES "equipment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "field_entry" ADD CONSTRAINT "field_entry_orgId_operatorMembershipId_fkey" FOREIGN KEY ("orgId", "operatorMembershipId") REFERENCES "membership"("orgId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "field_entry_version" ADD CONSTRAINT "field_entry_version_orgId_fieldEntryId_fkey" FOREIGN KEY ("orgId", "fieldEntryId") REFERENCES "field_entry"("orgId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attachment" ADD CONSTRAINT "attachment_fieldEntryId_fkey" FOREIGN KEY ("fieldEntryId") REFERENCES "field_entry"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attachment" ADD CONSTRAINT "attachment_measurementId_fkey" FOREIGN KEY ("measurementId") REFERENCES "measurement"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "review" ADD CONSTRAINT "review_orgId_fieldEntryId_fkey" FOREIGN KEY ("orgId", "fieldEntryId") REFERENCES "field_entry"("orgId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "measurement" ADD CONSTRAINT "measurement_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "measurement" ADD CONSTRAINT "measurement_orgId_contractId_fkey" FOREIGN KEY ("orgId", "contractId") REFERENCES "contract"("orgId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "measurement" ADD CONSTRAINT "measurement_supersedesId_fkey" FOREIGN KEY ("supersedesId") REFERENCES "measurement"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "measurement_line" ADD CONSTRAINT "measurement_line_orgId_measurementId_fkey" FOREIGN KEY ("orgId", "measurementId") REFERENCES "measurement"("orgId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "measurement_line" ADD CONSTRAINT "measurement_line_orgId_contractItemId_fkey" FOREIGN KEY ("orgId", "contractItemId") REFERENCES "contract_item"("orgId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "measurement_allocation" ADD CONSTRAINT "measurement_allocation_orgId_measurementId_fkey" FOREIGN KEY ("orgId", "measurementId") REFERENCES "measurement"("orgId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "measurement_allocation" ADD CONSTRAINT "measurement_allocation_orgId_measurementLineId_fkey" FOREIGN KEY ("orgId", "measurementLineId") REFERENCES "measurement_line"("orgId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "measurement_allocation" ADD CONSTRAINT "measurement_allocation_orgId_fieldEntryId_fkey" FOREIGN KEY ("orgId", "fieldEntryId") REFERENCES "field_entry"("orgId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "measurement_exclusion" ADD CONSTRAINT "measurement_exclusion_orgId_measurementId_fkey" FOREIGN KEY ("orgId", "measurementId") REFERENCES "measurement"("orgId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "measurement_exclusion" ADD CONSTRAINT "measurement_exclusion_orgId_fieldEntryId_fkey" FOREIGN KEY ("orgId", "fieldEntryId") REFERENCES "field_entry"("orgId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "client_acceptance" ADD CONSTRAINT "client_acceptance_orgId_measurementId_fkey" FOREIGN KEY ("orgId", "measurementId") REFERENCES "measurement"("orgId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_event" ADD CONSTRAINT "audit_event_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
