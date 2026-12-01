import React from 'react';
import { CampaignWorkspaceProvider } from '@/components/layout/CampaignWorkspaceProvider';

export default async function CampaignLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ campaignId: string }>;
}) {
  const { campaignId } = await params;
  return (
    <CampaignWorkspaceProvider campaignId={campaignId}>
      {children}
    </CampaignWorkspaceProvider>
  );
}
