-- Garantias de integridade que o schema Prisma não expressa.
-- ATENÇÃO: ao gerar novas migrations com `prisma migrate dev`, o Prisma pode propor DROP destes
-- objetos (ele não os conhece). Remova esses DROPs da migration gerada. Ver docs/ARQUITETURA.md.

CREATE EXTENSION IF NOT EXISTS btree_gist;

-- Tarifas: sem vigências sobrepostas por item; valores válidos.
ALTER TABLE "rate_version"
  ADD CONSTRAINT "rate_version_cents_nonneg" CHECK ("rateCents" >= 0),
  ADD CONSTRAINT "rate_version_valid_range" CHECK ("validTo" IS NULL OR "validTo" >= "validFrom"),
  ADD CONSTRAINT "rate_version_no_overlap" EXCLUDE USING gist (
    "contractItemId" WITH =,
    daterange("validFrom", COALESCE("validTo", 'infinity'::date), '[]') WITH &&
  );

-- Um lançamento só pode estar alocado a uma medição válida por vez.
CREATE UNIQUE INDEX "measurement_allocation_active_entry_key"
  ON "measurement_allocation" ("fieldEntryId") WHERE "releasedAt" IS NULL;

-- Vínculos opcionais também não cruzam empresas.
ALTER TABLE "field_entry"
  ADD CONSTRAINT "field_entry_org_equipment_fkey" FOREIGN KEY ("orgId", "equipmentId")
  REFERENCES "equipment" ("orgId", "id") ON DELETE RESTRICT;
ALTER TABLE "attachment"
  ADD CONSTRAINT "attachment_org_entry_fkey" FOREIGN KEY ("orgId", "fieldEntryId")
  REFERENCES "field_entry" ("orgId", "id") ON DELETE RESTRICT,
  ADD CONSTRAINT "attachment_org_measurement_fkey" FOREIGN KEY ("orgId", "measurementId")
  REFERENCES "measurement" ("orgId", "id") ON DELETE RESTRICT;
ALTER TABLE "measurement"
  ADD CONSTRAINT "measurement_org_supersedes_fkey" FOREIGN KEY ("orgId", "supersedesId")
  REFERENCES "measurement" ("orgId", "id") ON DELETE RESTRICT;
ALTER TABLE "membership"
  ADD CONSTRAINT "membership_org_customer_fkey" FOREIGN KEY ("orgId", "customerId")
  REFERENCES "customer" ("orgId", "id") ON DELETE RESTRICT;

-- Quantidades e períodos.
ALTER TABLE "field_entry"
  ADD CONSTRAINT "field_entry_quantity_positive" CHECK ("quantity" IS NULL OR "quantity" > 0),
  ADD CONSTRAINT "field_entry_minutes_positive" CHECK ("billableMinutes" IS NULL OR "billableMinutes" > 0),
  ADD CONSTRAINT "field_entry_cancel_reason" CHECK ("status" <> 'CANCELLED' OR "cancelReason" IS NOT NULL);
ALTER TABLE "field_entry_version"
  ADD CONSTRAINT "field_entry_version_break_nonneg" CHECK ("breakMinutes" IS NULL OR "breakMinutes" >= 0);
ALTER TABLE "measurement"
  ADD CONSTRAINT "measurement_period_range" CHECK ("periodEnd" >= "periodStart");
ALTER TABLE "measurement_line"
  ADD CONSTRAINT "measurement_line_amount_nonneg" CHECK ("amountCents" >= 0);

-- Auditoria append-only.
CREATE OR REPLACE FUNCTION audit_event_immutable() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'audit_event é somente inclusão';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER audit_event_no_update BEFORE UPDATE OR DELETE ON "audit_event"
  FOR EACH ROW EXECUTE FUNCTION audit_event_immutable();

-- Versões congeladas de apontamento não mudam.
CREATE OR REPLACE FUNCTION field_entry_version_frozen() RETURNS trigger AS $$
BEGIN
  IF OLD."frozen" THEN
    RAISE EXCEPTION 'versão de apontamento congelada não pode ser alterada';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER field_entry_version_no_update_frozen BEFORE UPDATE OR DELETE ON "field_entry_version"
  FOR EACH ROW EXECUTE FUNCTION field_entry_version_frozen();
