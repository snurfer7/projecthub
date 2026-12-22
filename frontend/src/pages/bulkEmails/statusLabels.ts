export function campaignStatusLabel(status: string): string {
  switch (status) {
    case 'sending':
      return '送信中';
    case 'completed':
      return '完了';
    case 'partial':
      return '一部失敗';
    case 'failed':
      return '失敗';
    default:
      return status;
  }
}

export function campaignStatusClass(status: string): string {
  switch (status) {
    case 'sending':
      return 'bg-blue-100 text-blue-700';
    case 'completed':
      return 'bg-green-100 text-green-700';
    case 'partial':
      return 'bg-yellow-100 text-yellow-800';
    case 'failed':
      return 'bg-red-100 text-red-700';
    default:
      return 'bg-gray-100 text-gray-700';
  }
}

export function recipientStatusLabel(status: string): string {
  switch (status) {
    case 'sent':
      return '送信済';
    case 'failed':
      return '失敗';
    case 'skipped':
      return 'スキップ';
    case 'pending':
      return '待機';
    default:
      return status;
  }
}

export function recipientStatusClass(status: string): string {
  switch (status) {
    case 'sent':
      return 'bg-green-100 text-green-700';
    case 'failed':
      return 'bg-red-100 text-red-700';
    case 'skipped':
      return 'bg-gray-100 text-gray-600';
    case 'pending':
      return 'bg-blue-100 text-blue-700';
    default:
      return 'bg-gray-100 text-gray-700';
  }
}
