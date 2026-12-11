-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "EventStatus" AS ENUM ('DRAFT', 'DRAWN', 'CLOSED');

-- CreateTable
CREATE TABLE "Event" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "status" "EventStatus" NOT NULL DEFAULT 'DRAFT',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Event_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Participant" (
    "id" UUID NOT NULL,
    "eventId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "invitationTokenHash" CHAR(64) NOT NULL,
    "firstRevealedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Participant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Assignment" (
    "id" UUID NOT NULL,
    "eventId" UUID NOT NULL,
    "giverId" UUID NOT NULL,
    "recipientId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Assignment_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Assignment_no_self_assignment" CHECK ("giverId" <> "recipientId")
);

-- CreateIndex
CREATE UNIQUE INDEX "Participant_invitationTokenHash_key" ON "Participant"("invitationTokenHash");

-- CreateIndex
CREATE UNIQUE INDEX "Participant_eventId_id_key" ON "Participant"("eventId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Assignment_eventId_giverId_key" ON "Assignment"("eventId", "giverId");

-- CreateIndex
CREATE UNIQUE INDEX "Assignment_eventId_recipientId_key" ON "Assignment"("eventId", "recipientId");

-- AddForeignKey
ALTER TABLE "Participant" ADD CONSTRAINT "Participant_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Assignment" ADD CONSTRAINT "Assignment_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Assignment" ADD CONSTRAINT "Assignment_eventId_giverId_fkey" FOREIGN KEY ("eventId", "giverId") REFERENCES "Participant"("eventId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "Assignment" ADD CONSTRAINT "Assignment_eventId_recipientId_fkey" FOREIGN KEY ("eventId", "recipientId") REFERENCES "Participant"("eventId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

