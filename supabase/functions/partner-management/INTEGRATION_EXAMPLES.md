# Partner Management API Integration Examples

This document provides examples of how to integrate the Partner Management API into your frontend application.

## Prerequisites

Make sure you have:
1. Supabase client configured in your app
2. User authentication set up
3. User has appropriate role (admin for management operations)

## Frontend Integration (React/TypeScript)

### 1. Create a Partner API Service

```typescript
// src/services/partnerApi.ts
import { supabase } from '@/integrations/supabase/client';

const FUNCTIONS_URL = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/partner-management`;

interface PartnerRegistration {
  basic_info: {
    name: string;
    description?: string;
    website?: string;
    contact_email: string;
    contact_name?: string;
  };
  oauth_settings?: {
    client_id: string;
    client_secret: string;
    redirect_uri: string;
    scopes?: string;
  };
  saml_settings?: {
    entity_id: string;
    sso_url: string;
    certificate: string;
    private_key?: string;
  };
  integration_config?: Array<{
    integration_type: 'lms' | 'sso' | 'api' | 'webhook';
    enabled?: boolean;
    config?: Record<string, any>;
    webhook_url?: string;
    webhook_secret?: string;
    webhook_events?: string[];
  }>;
}

class PartnerAPIService {
  private async getAuthHeader() {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) throw new Error('Not authenticated');
    return `Bearer ${session.access_token}`;
  }

  async registerPartner(data: PartnerRegistration) {
    const response = await fetch(`${FUNCTIONS_URL}/register`, {
      method: 'POST',
      headers: {
        'Authorization': await this.getAuthHeader(),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(data),
    });

    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error || 'Registration failed');
    }

    return response.json();
  }

  async listPartners() {
    const response = await fetch(FUNCTIONS_URL, {
      headers: {
        'Authorization': await this.getAuthHeader(),
      },
    });

    if (!response.ok) {
      throw new Error('Failed to fetch partners');
    }

    return response.json();
  }

  async getPartner(id: string) {
    const response = await fetch(`${FUNCTIONS_URL}/${id}`, {
      headers: {
        'Authorization': await this.getAuthHeader(),
      },
    });

    if (!response.ok) {
      throw new Error('Partner not found');
    }

    return response.json();
  }

  async approvePartner(id: string, status: 'approved' | 'rejected' | 'suspended') {
    const response = await fetch(`${FUNCTIONS_URL}/${id}/approve`, {
      method: 'PUT',
      headers: {
        'Authorization': await this.getAuthHeader(),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ status }),
    });

    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error || 'Failed to update status');
    }

    return response.json();
  }

  async updatePartner(id: string, data: Partial<PartnerRegistration>) {
    const response = await fetch(`${FUNCTIONS_URL}/${id}`, {
      method: 'PUT',
      headers: {
        'Authorization': await this.getAuthHeader(),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(data),
    });

    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error || 'Update failed');
    }

    return response.json();
  }

  async deletePartner(id: string) {
    const response = await fetch(`${FUNCTIONS_URL}/${id}`, {
      method: 'DELETE',
      headers: {
        'Authorization': await this.getAuthHeader(),
      },
    });

    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error || 'Delete failed');
    }

    return response.json();
  }

  async getUploadUrl(partnerId: string, fileName: string) {
    const response = await fetch(`${FUNCTIONS_URL}/upload-url`, {
      method: 'POST',
      headers: {
        'Authorization': await this.getAuthHeader(),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        partner_id: partnerId,
        file_name: fileName,
      }),
    });

    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error || 'Failed to get upload URL');
    }

    return response.json();
  }

  async uploadLogo(partnerId: string, file: File) {
    // Get signed upload URL
    const { upload_url, token } = await this.getUploadUrl(partnerId, file.name);

    // Upload file to storage
    const uploadResponse = await fetch(upload_url, {
      method: 'PUT',
      body: file,
      headers: {
        'Content-Type': file.type,
        'x-upsert': 'true',
      },
    });

    if (!uploadResponse.ok) {
      throw new Error('File upload failed');
    }

    // Get public URL
    const { data } = supabase.storage
      .from('partner-logos')
      .getPublicUrl(token);

    return data.publicUrl;
  }
}

export const partnerAPI = new PartnerAPIService();
```

### 2. Use with React Query

```typescript
// src/hooks/usePartners.ts
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { partnerAPI } from '@/services/partnerApi';

export function usePartners() {
  return useQuery({
    queryKey: ['partners'],
    queryFn: () => partnerAPI.listPartners(),
  });
}

export function usePartner(id: string) {
  return useQuery({
    queryKey: ['partner', id],
    queryFn: () => partnerAPI.getPartner(id),
    enabled: !!id,
  });
}

export function useRegisterPartner() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: partnerAPI.registerPartner,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['partners'] });
    },
  });
}

export function useApprovePartner() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) =>
      partnerAPI.approvePartner(id, status as any),
    onSuccess: (_, { id }) => {
      queryClient.invalidateQueries({ queryKey: ['partners'] });
      queryClient.invalidateQueries({ queryKey: ['partner', id] });
    },
  });
}

export function useUpdatePartner() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: any }) =>
      partnerAPI.updatePartner(id, data),
    onSuccess: (_, { id }) => {
      queryClient.invalidateQueries({ queryKey: ['partners'] });
      queryClient.invalidateQueries({ queryKey: ['partner', id] });
    },
  });
}

export function useDeletePartner() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: string) => partnerAPI.deletePartner(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['partners'] });
    },
  });
}
```

### 3. Example Component: Partner Registration Form

```typescript
// src/components/PartnerRegistrationForm.tsx
import { useForm } from 'react-hook-form';
import { useRegisterPartner } from '@/hooks/usePartners';
import { toast } from 'sonner';

export function PartnerRegistrationForm() {
  const { register, handleSubmit, formState: { errors } } = useForm();
  const registerPartner = useRegisterPartner();

  const onSubmit = async (data: any) => {
    try {
      await registerPartner.mutateAsync({
        basic_info: {
          name: data.name,
          description: data.description,
          website: data.website,
          contact_email: data.contact_email,
          contact_name: data.contact_name,
        },
        oauth_settings: data.oauth_client_id ? {
          client_id: data.oauth_client_id,
          client_secret: data.oauth_client_secret,
          redirect_uri: data.oauth_redirect_uri,
        } : undefined,
      });

      toast.success('Partner registered successfully!');
    } catch (error) {
      toast.error(error.message);
    }
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
      <div>
        <label>Partner Name *</label>
        <input
          {...register('name', { required: true })}
          className="w-full border rounded px-3 py-2"
        />
        {errors.name && <span className="text-red-500">Required</span>}
      </div>

      <div>
        <label>Contact Email *</label>
        <input
          type="email"
          {...register('contact_email', { required: true })}
          className="w-full border rounded px-3 py-2"
        />
        {errors.contact_email && <span className="text-red-500">Required</span>}
      </div>

      {/* Add more fields as needed */}

      <button
        type="submit"
        disabled={registerPartner.isPending}
        className="bg-blue-500 text-white px-4 py-2 rounded"
      >
        {registerPartner.isPending ? 'Registering...' : 'Register Partner'}
      </button>
    </form>
  );
}
```

### 4. Example Component: Partner List (Admin)

```typescript
// src/components/PartnerList.tsx
import { usePartners, useApprovePartner } from '@/hooks/usePartners';
import { toast } from 'sonner';

export function PartnerList() {
  const { data, isLoading } = usePartners();
  const approvePartner = useApprovePartner();

  const handleApprove = async (id: string, status: string) => {
    try {
      await approvePartner.mutateAsync({ id, status });
      toast.success(`Partner ${status}!`);
    } catch (error) {
      toast.error(error.message);
    }
  };

  if (isLoading) return <div>Loading...</div>;

  return (
    <div className="space-y-4">
      {data?.partners.map((partner: any) => (
        <div key={partner.id} className="border rounded p-4">
          <h3 className="font-bold">{partner.name}</h3>
          <p className="text-gray-600">{partner.description}</p>
          <div className="mt-2">
            <span className={`px-2 py-1 rounded text-sm ${
              partner.status === 'approved' ? 'bg-green-100' :
              partner.status === 'pending' ? 'bg-yellow-100' :
              'bg-red-100'
            }`}>
              {partner.status}
            </span>
          </div>
          {partner.status === 'pending' && (
            <div className="mt-2 space-x-2">
              <button
                onClick={() => handleApprove(partner.id, 'approved')}
                className="bg-green-500 text-white px-3 py-1 rounded"
              >
                Approve
              </button>
              <button
                onClick={() => handleApprove(partner.id, 'rejected')}
                className="bg-red-500 text-white px-3 py-1 rounded"
              >
                Reject
              </button>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
```

## Direct API Usage (JavaScript/TypeScript)

If you're not using React, you can call the API directly:

```javascript
// Get JWT token from Supabase
const { data: { session } } = await supabase.auth.getSession();
const token = session.access_token;

// Register a partner
const response = await fetch('https://your-project.supabase.co/functions/v1/partner-management/register', {
  method: 'POST',
  headers: {
    'Authorization': `Bearer ${token}`,
    'Content-Type': 'application/json',
  },
  body: JSON.stringify({
    basic_info: {
      name: 'My Partner',
      contact_email: 'partner@example.com',
    },
    oauth_settings: {
      client_id: 'client-123',
      client_secret: 'secret-456',
      redirect_uri: 'https://partner.com/callback',
    },
  }),
});

const data = await response.json();
console.log(data);
```

## Error Handling

Always wrap API calls in try-catch blocks:

```typescript
try {
  const result = await partnerAPI.registerPartner(data);
  toast.success('Success!');
} catch (error) {
  if (error.message.includes('Authentication required')) {
    toast.error('Please log in first');
  } else if (error.message.includes('Admin role required')) {
    toast.error('You need admin privileges');
  } else {
    toast.error(error.message);
  }
}
```

## Testing

For testing, you can mock the API service:

```typescript
// src/services/__mocks__/partnerApi.ts
export const partnerAPI = {
  registerPartner: jest.fn(),
  listPartners: jest.fn(),
  getPartner: jest.fn(),
  // ... other methods
};
```
