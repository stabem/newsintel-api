type FeedQualitySnapshot = {
  captured_at: string;
  workspace_id: string;
  user_key: string;
  page: number;
  count: number;
  no_image_rate: number;
  unknown_bias_rate: number;
  duplication_rate: number;
  lang_distribution: Record<string, number>;
};

const latestByWorkspace = new Map<string, FeedQualitySnapshot>();

export function recordFeedQuality(snapshot: FeedQualitySnapshot) {
  latestByWorkspace.set(snapshot.workspace_id, snapshot);
}

export function getFeedQuality(workspaceId: string): FeedQualitySnapshot | null {
  return latestByWorkspace.get(workspaceId) || null;
}
