ALTER TABLE "Participant" ADD COLUMN "photoKey" UUID;
CREATE UNIQUE INDEX "Participant_photoKey_key" ON "Participant"("photoKey");
