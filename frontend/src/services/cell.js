import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';

export const getCells = () => {
  return axios
    .get(`${process.env.PUBLIC_URL}/api/cell/id`)
    .then((res) => res.data)
    .catch((error) => {
      console.log('Error getting cells:', error.response ? error.response.data : error.message);
    });
};

export const getCellSensors = (cellId) => {
  return axios
    .get(`${process.env.PUBLIC_URL}/api/cell/${cellId}/sensors`)
    .then((res) => res.data)
    .catch((error) => {
      console.log('Error getting cell sensors:', error.response ? error.response.data : error.message);
      return [];
    });
};

// Get cells with their tags included
export const getCellsWithTags = () => {
  return axios
    .get(`${process.env.PUBLIC_URL}/api/cell/`)
    .then((res) => res.data)
    .catch((error) => {
      console.log('Error getting cells with tags:', error.response ? error.response.data : error.message);
    });
};

// axiosPrivate adds the access token and refreshes it when it has expired
export const addCell = (cellName, location, longitude, latitude, archive, metadata, axiosPrivate) => {
  return axiosPrivate
    .post(`${process.env.PUBLIC_URL}/cell/`, {
      name: cellName,
      location: location,
      longitude: longitude,
      latitude: latitude,
      archive: archive,
      metadata: metadata,
    })
    .then((res) => res.data)
    .catch((error) => {
      console.log(error);
      throw error;
    });
};
// used to edit cell data in the table with put request
export const updateCell = async (cellId, updatedData, accessToken) => {
  return axios
    .put(`${process.env.PUBLIC_URL}/api/cell/${cellId}`, updatedData, {
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
    })
    .then((res) => res.data)
    .catch((error) => {
      console.log(error);
      throw error;
    });
};

export const deleteCell = async (cellId, accessToken) => {
  return axios
    .delete(`${process.env.PUBLIC_URL}/api/cell/${cellId}`, {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    })
    .then((res) => res.data)
    .catch((error) => {
      console.log(error);
      throw error;
    });
};

export const shareCell = async (cellId, email, accessToken) => {
  const url = `${process.env.PUBLIC_URL}/api/cell/${cellId}/share`;

  try {
    const response = await axios.post(
      url,
      { email },
      {
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
      },
    );
    return response.data;
  } catch (error) {
    console.error('Error sharing cell:', error.response ? error.response.data : error.message);
    throw error;
  }
};

export const getUserCells = (axiosPrivate) => {
  return axiosPrivate.get(`${process.env.PUBLIC_URL}/cell/?user=True`).then((res) => res.data);
};

export const useCells = () =>
  useQuery({
    queryKey: ['cell info'],
    queryFn: () => getCells(),
    refetchOnWindowFocus: true,
  });

export const useCellsWithTags = () =>
  useQuery({
    queryKey: ['cells with tags'],
    queryFn: getCellsWithTags,
    refetchOnWindowFocus: true,
  });

export const useUserCells = (axiosPrivate) =>
  useQuery({
    queryKey: ['user cell info'],
    queryFn: () => getUserCells(axiosPrivate),
    refetchOnWindowFocus: true,
  });

export const setCellArchive = async (cellId, archive, axiosPrivate) => {
  const url = `/cell/${cellId}`;
  try {
    const response = await axiosPrivate.put(url, { archive });
    return response.data;
  } catch (error) {
    console.error('Error setting cell archive:', error.response ? error.response.data : error.message);
    throw error;
  }
};

export const useSetCellArchive = (axiosPrivate) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ cellId, archive }) => setCellArchive(cellId, archive, axiosPrivate),
    onSuccess: () => {
      // Invalidate or refetch the cells query to get updated data
      queryClient.invalidateQueries(['cell info']);
    },
    onError: (error) => {
      console.error('Error setting cell archive:', error.response ? error.response.data : error.message);
    },
  });
};
