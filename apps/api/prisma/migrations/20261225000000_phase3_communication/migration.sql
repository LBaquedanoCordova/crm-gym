-- CreateEnum
CREATE TYPE "MessageType" AS ENUM ('WELCOME', 'PAYMENT_CONFIRMATION', 'EXPIRATION_REMINDER');

-- CreateEnum
CREATE TYPE "MessageChannel" AS ENUM ('WHATSAPP', 'WA_ME');

-- CreateEnum
CREATE TYPE "MessageStatus" AS ENUM ('PENDING', 'SENT', 'FAILED', 'SKIPPED');

-- CreateTable
CREATE TABLE "tenant_settings" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "whatsapp_enabled" BOOLEAN NOT NULL DEFAULT false,
    "whatsapp_phone_number_id" TEXT,
    "whatsapp_access_token" TEXT,
    "reminder_enabled" BOOLEAN NOT NULL DEFAULT true,
    "reminder_offsets_days" INTEGER[] DEFAULT ARRAY[7, 1]::INTEGER[],
    "welcome_enabled" BOOLEAN NOT NULL DEFAULT true,
    "payment_confirmation_enabled" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "tenant_settings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "communication_messages" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "type" "MessageType" NOT NULL,
    "channel" "MessageChannel" NOT NULL DEFAULT 'WHATSAPP',
    "status" "MessageStatus" NOT NULL DEFAULT 'PENDING',
    "client_id" UUID,
    "membership_id" UUID,
    "to_phone" TEXT,
    "template_name" TEXT,
    "payload" JSONB,
    "period_end" DATE,
    "reminder_offset" INTEGER,
    "provider_message_id" TEXT,
    "error" TEXT,
    "sent_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "communication_messages_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "tenant_settings_tenant_id_key" ON "tenant_settings"("tenant_id");

-- CreateIndex
CREATE INDEX "communication_messages_tenant_id_idx" ON "communication_messages"("tenant_id");

-- CreateIndex
CREATE INDEX "communication_messages_tenant_id_created_at_idx" ON "communication_messages"("tenant_id", "created_at");

-- CreateIndex
CREATE INDEX "communication_messages_tenant_id_type_status_idx" ON "communication_messages"("tenant_id", "type", "status");

-- CreateIndex
CREATE INDEX "communication_messages_tenant_id_client_id_idx" ON "communication_messages"("tenant_id", "client_id");

-- CreateIndex
CREATE UNIQUE INDEX "comm_reminder_dedup" ON "communication_messages"("tenant_id", "membership_id", "type", "period_end", "reminder_offset");

-- AddForeignKey
ALTER TABLE "tenant_settings" ADD CONSTRAINT "tenant_settings_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "communication_messages" ADD CONSTRAINT "communication_messages_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "communication_messages" ADD CONSTRAINT "communication_messages_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "communication_messages" ADD CONSTRAINT "communication_messages_membership_id_fkey" FOREIGN KEY ("membership_id") REFERENCES "memberships"("id") ON DELETE SET NULL ON UPDATE CASCADE;
