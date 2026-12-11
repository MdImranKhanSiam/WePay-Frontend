// Shapes of the data the backend sends. Keep these in sync with the Prisma models.

export type Role = 'OWNER' | 'ADMIN' | 'MERCHANT';

export type User = {
  id: number;
  email: string;
  fullName: string;
  role: Role;
};

export type GatewayStatus = 'ACTIVE' | 'DISABLED';

export type Gateway = {
  id: number;
  code: string;
  name: string;
  logoUrl: string | null;
  currency: string;
  status: GatewayStatus;
  createdAt: string;
  updatedAt: string;
};

// what the "add gateway" form sends
export type NewGateway = Pick<Gateway, 'name' | 'code' | 'currency' | 'logoUrl'>;

// what an edit can change; every field is optional, like the backend's PATCH
export type GatewayChanges = Partial<Pick<Gateway, 'name' | 'logoUrl' | 'status'>>;