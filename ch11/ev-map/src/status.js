export const statuses = [
  { code: '2', label: '충전 대기', color: '#d5ff62' },
  { code: '3', label: '충전 중', color: '#59d1f5' },
  { code: '9', label: '상태 미확인', color: '#aab8c3' },
  { code: '5', label: '점검 중', color: '#ffce51' },
  { code: '1', label: '통신 이상', color: '#ff8476' },
  { code: '6', label: '예약 중', color: '#c9a6fc' },
  { code: '4', label: '운영 중지', color: '#788ca4' },
];

export const formatNumber = new Intl.NumberFormat('ko-KR').format;
