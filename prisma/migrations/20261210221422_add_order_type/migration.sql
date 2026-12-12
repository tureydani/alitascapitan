-- CreateEnum
CREATE TYPE "OrderType" AS ENUM ('para_llevar', 'en_local');

-- AlterTable
ALTER TABLE "orders" ADD COLUMN     "order_type" "OrderType" NOT NULL DEFAULT 'para_llevar';
