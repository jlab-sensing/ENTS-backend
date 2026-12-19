import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

// axiosPrivate adds the access token and refreshes it when it has expired
const webhooksUrl = (cellId) => `/cell/${cellId}/webhooks`;

export const getCellWebhooks = (axiosPrivate, cellId) => axiosPrivate.get(webhooksUrl(cellId)).then((res) => res.data);

// the response is the only time the secret is returned
export const createCellWebhook = (axiosPrivate, cellId, url) =>
  axiosPrivate.post(webhooksUrl(cellId), { url }).then((res) => res.data);

export const setCellWebhookEnabled = (axiosPrivate, cellId, webhookId, enabled) =>
  axiosPrivate.put(`${webhooksUrl(cellId)}/${webhookId}`, { enabled }).then((res) => res.data);

export const deleteCellWebhook = (axiosPrivate, cellId, webhookId) =>
  axiosPrivate.delete(`${webhooksUrl(cellId)}/${webhookId}`).then((res) => res.data);

// sends a signed POST right away, even when the webhook is off
export const sendCellWebhookTest = (axiosPrivate, cellId, webhookId) =>
  axiosPrivate.post(`${webhooksUrl(cellId)}/${webhookId}/test`).then((res) => res.data);

export const useCellWebhooks = (axiosPrivate, cellId, enabled) =>
  useQuery({
    queryKey: ['cell webhooks', cellId],
    queryFn: () => getCellWebhooks(axiosPrivate, cellId),
    enabled,
    // a 403 for a cell shared with you won't change on retry
    retry: false,
    refetchOnWindowFocus: false,
  });

// reloads the cell's list after a change, so the list is only kept in the query cache
export const useCellWebhookMutation = (cellId, mutationFn) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () => queryClient.invalidateQueries(['cell webhooks', cellId]),
  });
};
