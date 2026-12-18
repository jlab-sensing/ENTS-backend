import axios from 'axios';

/**
 * Decode an ENTS measurement protobuf payload via the backend API.
 * @param {object} params
 * @param {string} params.payload
 * @param {'hex'|'base64'} [params.encoding='hex']
 * @param {string} [params.messageType='auto']
 * @returns {Promise<{ messageType: string, byteLength: number, decoded: object }>}
 */
export async function decodeProtobufPayload({
  payload,
  encoding = 'hex',
  messageType = 'auto',
}) {
  const baseUrl = process.env.PUBLIC_URL || '';
  try {
    const res = await axios.post(`${baseUrl}/api/proto/decode`, {
      payload,
      encoding,
      message_type: messageType,
    });
    return res.data;
  } catch (error) {
    const message = error.response?.data?.error;
    if (message) {
      throw new Error(message);
    }
    throw error;
  }
}
