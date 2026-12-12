-- AlterTable
ALTER TABLE "cash_movements" ALTER COLUMN "cash_session_id" DROP DEFAULT;

-- AlterTable
ALTER TABLE "orders" ADD COLUMN     "guest_name" TEXT;
