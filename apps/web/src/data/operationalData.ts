import { demoInspections } from './inspectionDemoData';

export interface CheckpostRecord {
  id: string;
  code: string;
  name: string;
  station: string;
  district: string;
  lat?: number;
  lng?: number;
  status: 'Active' | 'Inactive' | 'Monitoring';
  officer: string;
}

export interface InspectionSummary {
  id: string;
  referenceNumber: string;
  checkpostId: string;
  checkpostName: string;
  checkpostCode: string;
  vehicleRegistration: string;
  inspectionStartedAt: string;
  officerName: string;
  status: 'draft' | 'submitted' | 'under_review' | 'completed' | 'referred';
}

export type DataConnection =
  | { status: 'demo' }
  | { status: 'configured' };

export const demoCheckposts: CheckpostRecord[] = [
  { id:'cp1', code:'CP-SYN-101', name:'Synthetic Shivamogga NH Junction', station:'Synthetic North Police Station', district:'Shivamogga', lat:13.935, lng:75.575, status:'Active', officer:'Synthetic Officer 01' },
  { id:'cp2', code:'CP-SYN-102', name:'Synthetic Shivamogga East Junction', station:'Synthetic East Police Station', district:'Shivamogga', lat:13.929, lng:75.625, status:'Active', officer:'Synthetic Officer 02' },
  { id:'cp3', code:'CP-SYN-103', name:'Synthetic North Bypass', station:'Synthetic North Police Station', district:'Shivamogga', lat:13.955, lng:75.555, status:'Monitoring', officer:'Unassigned' },
];

export const demoInspectionSummaries: InspectionSummary[] = demoInspections.map((inspection) => ({
  id: inspection.id,
  referenceNumber: inspection.referenceNumber,
  checkpostId: inspection.checkpostId,
  checkpostName: inspection.checkpostName,
  checkpostCode: inspection.checkpostCode,
  vehicleRegistration: inspection.vehicleRegistration,
  inspectionStartedAt: inspection.inspectionStartedAt,
  officerName: inspection.officerName,
  status: inspection.status,
}));

export interface OperationalData {
  checkposts: CheckpostRecord[];
  inspections: InspectionSummary[];
  connection: DataConnection;
}

export const demoOperationalData = (connection: DataConnection = { status: 'demo' }): OperationalData => ({
  checkposts: demoCheckposts,
  inspections: demoInspectionSummaries,
  connection,
});
