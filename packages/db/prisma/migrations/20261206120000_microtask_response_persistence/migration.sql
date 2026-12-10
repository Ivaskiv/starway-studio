-- One response per task, with database-enforced matching ownership.
CREATE UNIQUE INDEX "MicroTask_id_userId_key" ON "MicroTask"("id", "userId");

CREATE TABLE "MicroTaskResponse" (
  "id" TEXT NOT NULL,
  "microTaskId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "reflection" TEXT NOT NULL DEFAULT '',
  "completed" BOOLEAN NOT NULL DEFAULT false,
  "allowAnalysis" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  "completedAt" TIMESTAMP(3),
  CONSTRAINT "MicroTaskResponse_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "MicroTaskResponse_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "MicroTaskResponse_microTaskId_userId_fkey" FOREIGN KEY ("microTaskId", "userId") REFERENCES "MicroTask"("id", "userId") ON DELETE CASCADE ON UPDATE RESTRICT
);
CREATE UNIQUE INDEX "MicroTaskResponse_microTaskId_key" ON "MicroTaskResponse"("microTaskId");
CREATE UNIQUE INDEX "MicroTaskResponse_microTaskId_userId_key" ON "MicroTaskResponse"("microTaskId", "userId");
CREATE INDEX "MicroTaskResponse_userId_updatedAt_idx" ON "MicroTaskResponse"("userId", "updatedAt");

-- Access is through the existing authenticated backend, not the Data API.
ALTER TABLE "MicroTaskResponse" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "MicroTaskResponse" FROM PUBLIC, anon, authenticated;
