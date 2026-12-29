export type InspectionStatus =
  | 'draft'
  | 'submitted'
  | 'under_review'
  | 'completed'
  | 'referred';

export interface PersonRecord {
  id: string;
  personType: 'driver' | 'passenger';
  displayName: string;
  identityDocumentType: string;
  identityDocumentReference: string;
  remarks: string;
}

export interface DocumentCheck {
  id: string;
  subjectType: 'vehicle' | 'driver' | 'passenger';
  documentType: string;
  documentReference: string;
  checkStatus:
    | 'present'
    | 'missing'
    | 'invalid'
    | 'expired'
    | 'unable_to_verify'
    | 'not_applicable';
  checkedAt: string;
  remarks: string;
}

export interface Finding {
  id: string;
  type: 'cash' | 'goods';
  description: string;
  amountOrQuantity?: string;
  status: 'reported' | 'under_review' | 'cleared' | 'referred';
  custodyReference?: string;
  remarks?: string;
}

export interface EvidenceMetadata {
  id: string;
  evidenceReference: string;
  storageObjectPath: string;
  mimeType: string;
  sha256Hash: string;
  captureTime: string;
  coordinates: string;
  chainStatus: 'captured' | 'verified' | 'transferred';
  retentionClass: string;
}

export interface FollowUpAction {
  id: string;
  sequenceNumber: number;
  actionReference: string;
  actionType: string;
  status: 'open' | 'in_progress' | 'completed' | 'cancelled' | 'escalated';
  actionAt: string;
  outcome?: string;
}

export interface LinkedIncident {
  id: string;
  referenceNumber: string;
  incidentType: string;
  severity: string;
  status: 'reported' | 'under_review' | 'action_required' | 'escalated' | 'closed';
  occurredAt: string;
  summary: string;
  followUp: FollowUpAction[];
}

export interface InspectionDemoRecord {
  id: string;
  referenceNumber: string;
  checkpostId: string;
  checkpostName: string;
  checkpostCode: string;
  vehicleRegistration: string;
  vehicleCategory: string;
  vehicleMake: string;
  vehicleModel: string;
  modelYear: number;
  vehicleColor: string;
  inspectionStartedAt: string;
  inspectionCompletedAt: string;
  officerName: string;
  reviewerName: string;
  status: InspectionStatus;
  observations: string;
  persons: PersonRecord[];
  documentChecks: DocumentCheck[];
  findings: Finding[];
  evidence: EvidenceMetadata[];
  incidents: LinkedIncident[];
}

export const demoInspections: InspectionDemoRecord[] = [
  {
    id: '00000000-0000-4000-8000-000000000101',
    referenceNumber: 'INS-SYN-2026-001',
    checkpostId: '20000000-0000-4000-8000-000000000001',
    checkpostName: 'Synthetic Shivamogga NH Junction',
    checkpostCode: 'CP-SYN-101',
    vehicleRegistration: 'KA 00 XX 1010',
    vehicleCategory: 'Light goods vehicle',
    vehicleMake: 'Synthetic Motors',
    vehicleModel: 'Demo Utility',
    modelYear: 2024,
    vehicleColor: 'White',
    inspectionStartedAt: '2026-12-29T08:15:00+05:30',
    inspectionCompletedAt: '2026-12-29T08:48:00+05:30',
    officerName: 'Synthetic Field Officer 01',
    reviewerName: 'Synthetic Supervisor 01',
    status: 'under_review',
    observations: 'Synthetic operational review sample. No legal conclusion is recorded.',
    persons: [
      {
        id: 'person-101',
        personType: 'driver',
        displayName: 'Synthetic Driver',
        identityDocumentType: 'Synthetic test license',
        identityDocumentReference: '***-1010',
        remarks: 'Identity details masked for display.',
      },
      {
        id: 'person-102',
        personType: 'passenger',
        displayName: 'Synthetic Passenger',
        identityDocumentType: 'Synthetic test ID',
        identityDocumentReference: '***-1020',
        remarks: 'Present during the synthetic inspection.',
      },
    ],
    documentChecks: [
      {
        id: 'document-101',
        subjectType: 'vehicle',
        documentType: 'Synthetic registration certificate',
        documentReference: 'SRC-101',
        checkStatus: 'present',
        checkedAt: '2026-12-29T08:22:00+05:30',
        remarks: 'Synthetic document metadata only.',
      },
      {
        id: 'document-102',
        subjectType: 'driver',
        documentType: 'Synthetic driving authorization',
        documentReference: '***-1010',
        checkStatus: 'unable_to_verify',
        checkedAt: '2026-12-29T08:26:00+05:30',
        remarks: 'Requires authorized human review.',
      },
    ],
    findings: [
      {
        id: 'cash-101',
        type: 'cash',
        description: 'Synthetic cash observation',
        amountOrQuantity: 'INR 12,345 synthetic amount',
        status: 'under_review',
        remarks: 'No threshold or automatic conclusion applied.',
      },
      {
        id: 'goods-101',
        type: 'goods',
        description: 'Synthetic packaged demonstration goods',
        amountOrQuantity: '4 synthetic cartons',
        status: 'reported',
        custodyReference: 'CUST-SYN-101',
        remarks: 'Recorded for authorized review.',
      },
    ],
    evidence: [
      {
        id: 'evidence-101',
        evidenceReference: 'EV-SYN-2026-101',
        storageObjectPath:
          'checkposts/20000000-0000-4000-8000-000000000001/00000000-0000-4000-8000-000000000101/EV-SYN-2026-101.jpg',
        mimeType: 'image/jpeg',
        sha256Hash: '0000000000000000000000000000000000000000000000000000000000000000',
        captureTime: '2026-12-29T08:30:00+05:30',
        coordinates: '13.935000, 75.575000',
        chainStatus: 'verified',
        retentionClass: 'review_pending',
      },
    ],
    incidents: [
      {
        id: 'incident-101',
        referenceNumber: 'INC-SYN-2026-101',
        incidentType: 'Synthetic document review',
        severity: 'medium',
        status: 'action_required',
        occurredAt: '2026-12-29T08:26:00+05:30',
        summary: 'Synthetic case requiring supervisor follow-up.',
        followUp: [
          {
            id: 'follow-101',
            sequenceNumber: 1,
            actionReference: 'FU-SYN-2026-101',
            actionType: 'Synthetic document verification',
            status: 'in_progress',
            actionAt: '2026-12-29T09:10:00+05:30',
            outcome: 'Awaiting authorized review.',
          },
        ],
      },
    ],
  },
  {
    id: '00000000-0000-4000-8000-000000000102',
    referenceNumber: 'INS-SYN-2026-002',
    checkpostId: '20000000-0000-4000-8000-000000000002',
    checkpostName: 'Synthetic Shivamogga East Junction',
    checkpostCode: 'CP-SYN-102',
    vehicleRegistration: 'KA 00 YY 2020',
    vehicleCategory: 'Passenger bus',
    vehicleMake: 'Synthetic Coach',
    vehicleModel: 'Demo Shuttle',
    modelYear: 2022,
    vehicleColor: 'Blue',
    inspectionStartedAt: '2026-12-28T14:05:00+05:30',
    inspectionCompletedAt: '2026-12-28T14:36:00+05:30',
    officerName: 'Synthetic Field Officer 02',
    reviewerName: 'Synthetic Supervisor 01',
    status: 'completed',
    observations: 'Synthetic completed inspection with no sensitive personal data.',
    persons: [
      {
        id: 'person-201',
        personType: 'driver',
        displayName: 'Synthetic Driver',
        identityDocumentType: 'Synthetic test license',
        identityDocumentReference: '***-2020',
        remarks: 'Masked demonstration reference.',
      },
    ],
    documentChecks: [
      {
        id: 'document-201',
        subjectType: 'vehicle',
        documentType: 'Synthetic permit',
        documentReference: 'SPM-202',
        checkStatus: 'present',
        checkedAt: '2026-12-28T14:10:00+05:30',
        remarks: 'Sample record.',
      },
    ],
    findings: [],
    evidence: [],
    incidents: [],
  },
  {
    id: '00000000-0000-4000-8000-000000000103',
    referenceNumber: 'INS-SYN-2026-003',
    checkpostId: '20000000-0000-4000-8000-000000000001',
    checkpostName: 'Synthetic Shivamogga NH Junction',
    checkpostCode: 'CP-SYN-101',
    vehicleRegistration: 'KA 00 ZZ 3030',
    vehicleCategory: 'Car',
    vehicleMake: 'Synthetic Auto',
    vehicleModel: 'Demo Sedan',
    modelYear: 2023,
    vehicleColor: 'Grey',
    inspectionStartedAt: '2026-12-27T11:20:00+05:30',
    inspectionCompletedAt: '2026-12-27T11:41:00+05:30',
    officerName: 'Synthetic Field Officer 01',
    reviewerName: '',
    status: 'referred',
    observations: 'Synthetic referral for supervisor review.',
    persons: [],
    documentChecks: [
      {
        id: 'document-301',
        subjectType: 'driver',
        documentType: 'Synthetic identification',
        documentReference: '***-3030',
        checkStatus: 'missing',
        checkedAt: '2026-12-27T11:31:00+05:30',
        remarks: 'Requires follow-up under the approved procedure.',
      },
    ],
    findings: [],
    evidence: [
      {
        id: 'evidence-301',
        evidenceReference: 'EV-SYN-2026-301',
        storageObjectPath:
          'checkposts/20000000-0000-4000-8000-000000000001/00000000-0000-4000-8000-000000000103/EV-SYN-2026-301.pdf',
        mimeType: 'application/pdf',
        sha256Hash: '1111111111111111111111111111111111111111111111111111111111111111',
        captureTime: '2026-12-27T11:35:00+05:30',
        coordinates: '13.935000, 75.575000',
        chainStatus: 'captured',
        retentionClass: 'review_pending',
      },
    ],
    incidents: [
      {
        id: 'incident-301',
        referenceNumber: 'INC-SYN-2026-301',
        incidentType: 'Synthetic identification follow-up',
        severity: 'low',
        status: 'under_review',
        occurredAt: '2026-12-27T11:31:00+05:30',
        summary: 'Synthetic review-only incident.',
        followUp: [
          {
            id: 'follow-301',
            sequenceNumber: 1,
            actionReference: 'FU-SYN-2026-301',
            actionType: 'Synthetic review',
            status: 'open',
            actionAt: '2026-12-27T12:00:00+05:30',
          },
        ],
      },
    ],
  },
  {
    id: '00000000-0000-4000-8000-000000000104',
    referenceNumber: 'INS-SYN-2026-004',
    checkpostId: '20000000-0000-4000-8000-000000000002',
    checkpostName: 'Synthetic Shivamogga East Junction',
    checkpostCode: 'CP-SYN-102',
    vehicleRegistration: 'KA 00 AA 4040',
    vehicleCategory: 'Two-wheeler',
    vehicleMake: 'Synthetic Bike',
    vehicleModel: 'Demo 125',
    modelYear: 2025,
    vehicleColor: 'Black',
    inspectionStartedAt: '2026-12-26T17:10:00+05:30',
    inspectionCompletedAt: '2026-12-26T17:18:00+05:30',
    officerName: 'Synthetic Field Officer 02',
    reviewerName: '',
    status: 'submitted',
    observations: 'Synthetic submitted record awaiting review.',
    persons: [],
    documentChecks: [
      {
        id: 'document-401',
        subjectType: 'vehicle',
        documentType: 'Synthetic registration',
        documentReference: 'SRC-404',
        checkStatus: 'present',
        checkedAt: '2026-12-26T17:12:00+05:30',
        remarks: 'Synthetic record.',
      },
    ],
    findings: [],
    evidence: [],
    incidents: [],
  },
];

