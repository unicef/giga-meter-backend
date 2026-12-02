-- Daily ping summary for facilities other than schools (health today): one row
-- per facility, device and day. New table only; nothing else changes.

-- CreateTable
CREATE TABLE "connectivity_ping_checks_daily_aggr_entity" (
    "id" SERIAL NOT NULL,
    "timestamp_date" TIMESTAMP(3) NOT NULL,
    "facility_type_id" INTEGER NOT NULL,
    "giga_id" TEXT NOT NULL,
    "country_code" TEXT,
    "device_key" TEXT NOT NULL,
    "registration_id" BIGINT,
    "app_instance_id" TEXT,
    "is_connected_true" INTEGER NOT NULL,
    "is_connected_all" INTEGER NOT NULL,
    "uptime" DOUBLE PRECISION NOT NULL,
    "unloaded_latency_avg" DOUBLE PRECISION,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "connectivity_ping_checks_daily_aggr_entity_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "connectivity_ping_checks_daily_aggr_entity_giga_id_timestam_idx" ON "connectivity_ping_checks_daily_aggr_entity"("giga_id", "timestamp_date");

-- CreateIndex
CREATE INDEX "connectivity_ping_checks_daily_aggr_entity_country_code_tim_idx" ON "connectivity_ping_checks_daily_aggr_entity"("country_code", "timestamp_date");

-- CreateIndex
CREATE UNIQUE INDEX "connectivity_ping_checks_daily_aggr_entity_timestamp_date_f_key" ON "connectivity_ping_checks_daily_aggr_entity"("timestamp_date", "facility_type_id", "giga_id", "device_key");

-- AddForeignKey
ALTER TABLE "connectivity_ping_checks_daily_aggr_entity" ADD CONSTRAINT "connectivity_ping_checks_daily_aggr_entity_facility_type_i_fkey" FOREIGN KEY ("facility_type_id") REFERENCES "facility_type"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

