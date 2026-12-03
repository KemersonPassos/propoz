import { Redirect, useLocalSearchParams } from 'expo-router';
import React from 'react';

export default function PublicProposalRedirect() {
  const { id } = useLocalSearchParams();
  const targetId = Array.isArray(id) ? id[0] : id;
  return <Redirect href={`/view/${targetId}?preview=1` as any} />;
}
