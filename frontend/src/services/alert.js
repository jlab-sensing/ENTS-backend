import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

const ALERTS_KEY = ['alerts'];

// axiosPrivate adds the access token and refreshes it when it has expired
export const getAlerts = (axiosPrivate) => axiosPrivate.get('/alerts/').then((res) => res.data);

export const addAlert = (alert, axiosPrivate) => axiosPrivate.post('/alerts/', alert).then((res) => res.data);

export const updateAlert = (id, changes, axiosPrivate) =>
  axiosPrivate.put(`/alerts/${id}`, changes).then((res) => res.data);

export const deleteAlert = (id, axiosPrivate) => axiosPrivate.delete(`/alerts/${id}`).then((res) => res.data);

export const useAlerts = (axiosPrivate) =>
  useQuery({
    queryKey: ALERTS_KEY,
    queryFn: () => getAlerts(axiosPrivate),
  });

const useAlertMutation = (mutationFn) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSettled: () => queryClient.invalidateQueries(ALERTS_KEY),
  });
};

export const useAddAlert = (axiosPrivate) => useAlertMutation((alert) => addAlert(alert, axiosPrivate));

export const useUpdateAlert = (axiosPrivate) =>
  useAlertMutation(({ id, changes }) => updateAlert(id, changes, axiosPrivate));

export const useDeleteAlert = (axiosPrivate) => useAlertMutation((id) => deleteAlert(id, axiosPrivate));

/** Readable message for a failed alert request */
export const alertErrorMessage = (error) => {
  const data = error?.response?.data;
  const details = Object.values(data?.errors ?? {}).flat();
  return details.length > 0 ? details.join(' ') : data?.message ?? 'Something went wrong. Please try again.';
};
