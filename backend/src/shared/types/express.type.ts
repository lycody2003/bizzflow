declare global {
  namespace Express {
    interface Request {
      superAdmin?: {
        id: string;
        email: string;
        firstName: string;
        lastName: string;
      };
      auth?: {
        userId: string;
        email: string;
        businessId: string;
        isOwner: boolean;
        permissions: string[];
        role: {
          id: string;
          name: string;
          description: string;
          permissions: string[];
        } | null;
      };
    }
  }
}

export {};
