-- DropIndex
DROP INDEX "perfil_empresas_id_sector_key";

-- AlterTable
ALTER TABLE "ofertas" ADD COLUMN     "requisitos" TEXT,
ADD COLUMN     "tipo_empleo" VARCHAR(30);

-- CreateTable
CREATE TABLE "configuracion_sistema" (
    "clave" VARCHAR(60) NOT NULL,
    "valor" JSONB NOT NULL,
    "actualizado" TIMESTAMP(3) NOT NULL,
    "actualizado_por" VARCHAR(10),

    CONSTRAINT "configuracion_sistema_pkey" PRIMARY KEY ("clave")
);

