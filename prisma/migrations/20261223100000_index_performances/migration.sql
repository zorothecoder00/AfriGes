-- CreateIndex
CREATE INDEX "Client_pointDeVenteId_idx" ON "Client"("pointDeVenteId");

-- CreateIndex
CREATE INDEX "Client_agentTerrainId_idx" ON "Client"("agentTerrainId");

-- CreateIndex
CREATE INDEX "SessionCaisse_pointDeVenteId_idx" ON "SessionCaisse"("pointDeVenteId");

-- CreateIndex
CREATE INDEX "SessionCaisse_caissierId_idx" ON "SessionCaisse"("caissierId");

-- CreateIndex
CREATE INDEX "OperationCaissePDV_caissePDVId_idx" ON "OperationCaissePDV"("caissePDVId");

-- CreateIndex
CREATE INDEX "OperationCaisse_sessionId_idx" ON "OperationCaisse"("sessionId");

-- CreateIndex
CREATE INDEX "VenteDirecte_clientId_idx" ON "VenteDirecte"("clientId");

-- CreateIndex
CREATE INDEX "VenteDirecte_sessionCaisseId_idx" ON "VenteDirecte"("sessionCaisseId");

-- CreateIndex
CREATE INDEX "VenteDirecte_caissePDVId_idx" ON "VenteDirecte"("caissePDVId");

-- CreateIndex
CREATE INDEX "VenteDirecte_createdAt_idx" ON "VenteDirecte"("createdAt");

-- CreateIndex
CREATE INDEX "VenteDirecte_pointDeVenteId_createdAt_idx" ON "VenteDirecte"("pointDeVenteId", "createdAt");

-- CreateIndex
CREATE INDEX "LigneVenteDirecte_venteId_idx" ON "LigneVenteDirecte"("venteId");

-- CreateIndex
CREATE INDEX "LigneVenteDirecte_produitId_idx" ON "LigneVenteDirecte"("produitId");

-- CreateIndex
CREATE INDEX "SouscriptionPack_clientId_idx" ON "SouscriptionPack"("clientId");

-- CreateIndex
CREATE INDEX "SouscriptionPack_userId_idx" ON "SouscriptionPack"("userId");

-- CreateIndex
CREATE INDEX "SouscriptionPack_packId_idx" ON "SouscriptionPack"("packId");

-- CreateIndex
CREATE INDEX "SouscriptionPack_statut_idx" ON "SouscriptionPack"("statut");

-- CreateIndex
CREATE INDEX "VersementPack_souscriptionId_idx" ON "VersementPack"("souscriptionId");

-- CreateIndex
CREATE INDEX "VersementPack_statut_datePaiement_idx" ON "VersementPack"("statut", "datePaiement");

