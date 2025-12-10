import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { useNavigate } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Form, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Progress } from '@/components/ui/progress';
import { ArrowLeft, ArrowRight, CheckCircle2, Upload } from 'lucide-react';

const formSchema = z.object({
  // Basic Info
  organization_name: z.string().min(2, 'Organization name must be at least 2 characters'),
  contact_name: z.string().min(2, 'Contact name must be at least 2 characters'),
  contact_email: z.string().email('Invalid email address'),
  contact_phone: z.string().optional(),
  logo_file: z.any().optional(),
  
  // Auth Details
  auth_type: z.enum(['oauth', 'saml']),
  
  // OAuth fields
  oauth_client_id: z.string().optional(),
  oauth_client_secret: z.string().optional(),
  oauth_authorization_url: z.string().url().optional().or(z.literal('')),
  oauth_token_url: z.string().url().optional().or(z.literal('')),
  oauth_scopes: z.string().optional(),
  
  // SAML fields
  saml_sso_url: z.string().url().optional().or(z.literal('')),
  saml_entity_id: z.string().optional(),
  saml_certificate: z.string().optional(),
  
  // Integration Config
  api_endpoint: z.string().url().optional().or(z.literal('')),
  api_key: z.string().optional(),
  webhook_url: z.string().url().optional().or(z.literal('')),
  webhook_secret: z.string().optional(),
  notes: z.string().optional(),
}).refine((data) => {
  if (data.auth_type === 'oauth') {
    return data.oauth_client_id && data.oauth_client_secret && data.oauth_authorization_url && data.oauth_token_url;
  }
  return true;
}, {
  message: 'All OAuth fields are required when OAuth is selected',
  path: ['oauth_client_id'],
}).refine((data) => {
  if (data.auth_type === 'saml') {
    return data.saml_sso_url && data.saml_entity_id && data.saml_certificate;
  }
  return true;
}, {
  message: 'All SAML fields are required when SAML is selected',
  path: ['saml_sso_url'],
});

type FormValues = z.infer<typeof formSchema>;

const STEPS = ['Basic Info', 'Auth Details', 'Integration Config', 'Review'];

const PartnerOnboarding = () => {
  const [currentStep, setCurrentStep] = useState(0);
  const [logoPreview, setLogoPreview] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const navigate = useNavigate();

  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      organization_name: '',
      contact_name: '',
      contact_email: '',
      contact_phone: '',
      auth_type: 'oauth',
      oauth_scopes: 'read write',
      notes: '',
    },
  });

  const authType = form.watch('auth_type');

  const handleLogoUpload = async (file: File): Promise<string | null> => {
    try {
      const fileExt = file.name.split('.').pop();
      const fileName = `${Math.random().toString(36).substring(2)}-${Date.now()}.${fileExt}`;
      const filePath = `${fileName}`;

      const { error: uploadError } = await supabase.storage
        .from('partner-logos')
        .upload(filePath, file);

      if (uploadError) {
        throw uploadError;
      }

      const { data: { publicUrl } } = supabase.storage
        .from('partner-logos')
        .getPublicUrl(filePath);

      return publicUrl;
    } catch (error) {
      console.error('Error uploading logo:', error);
      toast.error('Failed to upload logo');
      return null;
    }
  };

  const onSubmit = async (values: FormValues) => {
    setIsSubmitting(true);
    toast.loading('Submitting partner application...', { id: 'partner-submit' });

    try {
      let logoUrl = null;
      if (values.logo_file?.[0]) {
        logoUrl = await handleLogoUpload(values.logo_file[0]);
      }

      const partnerData = {
        organization_name: values.organization_name,
        contact_name: values.contact_name,
        contact_email: values.contact_email,
        contact_phone: values.contact_phone || null,
        logo_url: logoUrl,
        auth_type: values.auth_type,
        oauth_client_id: values.auth_type === 'oauth' ? values.oauth_client_id : null,
        oauth_client_secret: values.auth_type === 'oauth' ? values.oauth_client_secret : null,
        oauth_authorization_url: values.auth_type === 'oauth' ? values.oauth_authorization_url : null,
        oauth_token_url: values.auth_type === 'oauth' ? values.oauth_token_url : null,
        oauth_scopes: values.auth_type === 'oauth' ? values.oauth_scopes : null,
        saml_sso_url: values.auth_type === 'saml' ? values.saml_sso_url : null,
        saml_entity_id: values.auth_type === 'saml' ? values.saml_entity_id : null,
        saml_certificate: values.auth_type === 'saml' ? values.saml_certificate : null,
        api_endpoint: values.api_endpoint || null,
        api_key: values.api_key || null,
        webhook_url: values.webhook_url || null,
        webhook_secret: values.webhook_secret || null,
        notes: values.notes || null,
        status: 'pending',
      };

      const { error } = await supabase
        .from('partners')
        .insert(partnerData);

      if (error) {
        throw error;
      }

      toast.success('Partner application submitted successfully!', { id: 'partner-submit' });
      setTimeout(() => {
        navigate('/');
      }, 2000);
    } catch (error) {
      console.error('Error submitting partner:', error);
      toast.error('Failed to submit partner application. Please try again.', { id: 'partner-submit' });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleNext = async () => {
    const fieldsToValidate = getStepFields(currentStep);
    const isValid = await form.trigger(fieldsToValidate);
    
    if (isValid) {
      if (currentStep < STEPS.length - 1) {
        setCurrentStep(currentStep + 1);
      }
    }
  };

  const handlePrevious = () => {
    if (currentStep > 0) {
      setCurrentStep(currentStep - 1);
    }
  };

  const getStepFields = (step: number): (keyof FormValues)[] => {
    switch (step) {
      case 0:
        return ['organization_name', 'contact_name', 'contact_email', 'contact_phone'];
      case 1:
        if (authType === 'oauth') {
          return ['auth_type', 'oauth_client_id', 'oauth_client_secret', 'oauth_authorization_url', 'oauth_token_url'];
        } else {
          return ['auth_type', 'saml_sso_url', 'saml_entity_id', 'saml_certificate'];
        }
      case 2:
        return ['api_endpoint', 'api_key', 'webhook_url'];
      default:
        return [];
    }
  };

  const renderStepContent = () => {
    switch (currentStep) {
      case 0:
        return (
          <div className="space-y-4">
            <FormField
              control={form.control}
              name="organization_name"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Organization Name *</FormLabel>
                  <FormControl>
                    <Input placeholder="Acme Corporation" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="contact_name"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Contact Name *</FormLabel>
                  <FormControl>
                    <Input placeholder="John Doe" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="contact_email"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Contact Email *</FormLabel>
                  <FormControl>
                    <Input type="email" placeholder="john@example.com" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="contact_phone"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Contact Phone</FormLabel>
                  <FormControl>
                    <Input placeholder="+1 (555) 123-4567" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="logo_file"
              render={({ field: { onChange, value, ...field } }) => (
                <FormItem>
                  <FormLabel>Organization Logo</FormLabel>
                  <FormControl>
                    <div className="space-y-2">
                      <Input
                        type="file"
                        accept="image/*"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) {
                            onChange(e.target.files);
                            const reader = new FileReader();
                            reader.onloadend = () => {
                              setLogoPreview(reader.result as string);
                            };
                            reader.readAsDataURL(file);
                          }
                        }}
                        {...field}
                      />
                      {logoPreview && (
                        <div className="flex items-center gap-2">
                          <img src={logoPreview} alt="Logo preview" className="h-16 w-16 object-contain border rounded" />
                        </div>
                      )}
                    </div>
                  </FormControl>
                  <FormDescription>Upload your organization's logo (PNG, JPG, or SVG)</FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />
          </div>
        );
      case 1:
        return (
          <div className="space-y-4">
            <FormField
              control={form.control}
              name="auth_type"
              render={({ field }) => (
                <FormItem className="space-y-3">
                  <FormLabel>Authentication Type *</FormLabel>
                  <FormControl>
                    <RadioGroup
                      onValueChange={field.onChange}
                      defaultValue={field.value}
                      className="flex flex-col space-y-1"
                    >
                      <FormItem className="flex items-center space-x-3 space-y-0">
                        <FormControl>
                          <RadioGroupItem value="oauth" />
                        </FormControl>
                        <FormLabel className="font-normal">
                          OAuth 2.0
                        </FormLabel>
                      </FormItem>
                      <FormItem className="flex items-center space-x-3 space-y-0">
                        <FormControl>
                          <RadioGroupItem value="saml" />
                        </FormControl>
                        <FormLabel className="font-normal">
                          SAML SSO
                        </FormLabel>
                      </FormItem>
                    </RadioGroup>
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            {authType === 'oauth' && (
              <>
                <FormField
                  control={form.control}
                  name="oauth_client_id"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>OAuth Client ID *</FormLabel>
                      <FormControl>
                        <Input placeholder="your-client-id" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="oauth_client_secret"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>OAuth Client Secret *</FormLabel>
                      <FormControl>
                        <Input type="password" placeholder="your-client-secret" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="oauth_authorization_url"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Authorization URL *</FormLabel>
                      <FormControl>
                        <Input placeholder="https://auth.example.com/authorize" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="oauth_token_url"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Token URL *</FormLabel>
                      <FormControl>
                        <Input placeholder="https://auth.example.com/token" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="oauth_scopes"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>OAuth Scopes</FormLabel>
                      <FormControl>
                        <Input placeholder="read write" {...field} />
                      </FormControl>
                      <FormDescription>Space-separated list of scopes</FormDescription>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </>
            )}

            {authType === 'saml' && (
              <>
                <FormField
                  control={form.control}
                  name="saml_sso_url"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>SAML SSO URL *</FormLabel>
                      <FormControl>
                        <Input placeholder="https://sso.example.com/saml" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="saml_entity_id"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>SAML Entity ID *</FormLabel>
                      <FormControl>
                        <Input placeholder="urn:example:entity:id" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="saml_certificate"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>SAML Certificate *</FormLabel>
                      <FormControl>
                        <Textarea 
                          placeholder="-----BEGIN CERTIFICATE-----&#10;...&#10;-----END CERTIFICATE-----"
                          className="font-mono text-sm"
                          rows={6}
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </>
            )}
          </div>
        );
      case 2:
        return (
          <div className="space-y-4">
            <FormField
              control={form.control}
              name="api_endpoint"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>API Endpoint</FormLabel>
                  <FormControl>
                    <Input placeholder="https://api.example.com" {...field} />
                  </FormControl>
                  <FormDescription>Base URL for API integration</FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="api_key"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>API Key</FormLabel>
                  <FormControl>
                    <Input type="password" placeholder="your-api-key" {...field} />
                  </FormControl>
                  <FormDescription>API key for authentication</FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="webhook_url"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Webhook URL</FormLabel>
                  <FormControl>
                    <Input placeholder="https://webhook.example.com/events" {...field} />
                  </FormControl>
                  <FormDescription>URL to receive webhook notifications</FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="webhook_secret"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Webhook Secret</FormLabel>
                  <FormControl>
                    <Input type="password" placeholder="your-webhook-secret" {...field} />
                  </FormControl>
                  <FormDescription>Secret for webhook signature verification</FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="notes"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Additional Notes</FormLabel>
                  <FormControl>
                    <Textarea 
                      placeholder="Any additional information about your integration..."
                      rows={4}
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
          </div>
        );
      case 3:
        const values = form.getValues();
        return (
          <div className="space-y-6">
            <div className="space-y-4">
              <div>
                <h3 className="font-semibold mb-2">Basic Information</h3>
                <dl className="grid grid-cols-2 gap-2 text-sm">
                  <dt className="text-muted-foreground">Organization:</dt>
                  <dd className="font-medium">{values.organization_name}</dd>
                  <dt className="text-muted-foreground">Contact Name:</dt>
                  <dd className="font-medium">{values.contact_name}</dd>
                  <dt className="text-muted-foreground">Contact Email:</dt>
                  <dd className="font-medium">{values.contact_email}</dd>
                  {values.contact_phone && (
                    <>
                      <dt className="text-muted-foreground">Contact Phone:</dt>
                      <dd className="font-medium">{values.contact_phone}</dd>
                    </>
                  )}
                </dl>
              </div>

              <div>
                <h3 className="font-semibold mb-2">Authentication Details</h3>
                <dl className="grid grid-cols-2 gap-2 text-sm">
                  <dt className="text-muted-foreground">Auth Type:</dt>
                  <dd className="font-medium uppercase">{values.auth_type}</dd>
                  {values.auth_type === 'oauth' ? (
                    <>
                      <dt className="text-muted-foreground">Client ID:</dt>
                      <dd className="font-medium">{values.oauth_client_id}</dd>
                      <dt className="text-muted-foreground">Authorization URL:</dt>
                      <dd className="font-medium text-xs break-all">{values.oauth_authorization_url}</dd>
                      <dt className="text-muted-foreground">Token URL:</dt>
                      <dd className="font-medium text-xs break-all">{values.oauth_token_url}</dd>
                    </>
                  ) : (
                    <>
                      <dt className="text-muted-foreground">SSO URL:</dt>
                      <dd className="font-medium text-xs break-all">{values.saml_sso_url}</dd>
                      <dt className="text-muted-foreground">Entity ID:</dt>
                      <dd className="font-medium">{values.saml_entity_id}</dd>
                    </>
                  )}
                </dl>
              </div>

              <div>
                <h3 className="font-semibold mb-2">Integration Configuration</h3>
                <dl className="grid grid-cols-2 gap-2 text-sm">
                  {values.api_endpoint && (
                    <>
                      <dt className="text-muted-foreground">API Endpoint:</dt>
                      <dd className="font-medium text-xs break-all">{values.api_endpoint}</dd>
                    </>
                  )}
                  {values.webhook_url && (
                    <>
                      <dt className="text-muted-foreground">Webhook URL:</dt>
                      <dd className="font-medium text-xs break-all">{values.webhook_url}</dd>
                    </>
                  )}
                  {values.notes && (
                    <>
                      <dt className="text-muted-foreground col-span-2">Notes:</dt>
                      <dd className="font-medium col-span-2">{values.notes}</dd>
                    </>
                  )}
                </dl>
              </div>
            </div>

            <div className="bg-muted p-4 rounded-lg">
              <p className="text-sm text-muted-foreground">
                By submitting this application, you agree that the information provided is accurate. 
                Your application will be reviewed by our team and you'll be notified of the status via email.
              </p>
            </div>
          </div>
        );
      default:
        return null;
    }
  };

  const progress = ((currentStep + 1) / STEPS.length) * 100;

  return (
    <div className="container mx-auto px-4 py-8 max-w-3xl">
      <Card>
        <CardHeader>
          <CardTitle className="text-2xl">Partner Onboarding</CardTitle>
          <CardDescription>
            Complete the steps below to register as a partner organization
          </CardDescription>
          <div className="space-y-2 pt-4">
            <div className="flex justify-between text-sm text-muted-foreground">
              {STEPS.map((step, index) => (
                <span
                  key={step}
                  className={index === currentStep ? 'text-primary font-medium' : ''}
                >
                  {step}
                </span>
              ))}
            </div>
            <Progress value={progress} />
          </div>
        </CardHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)}>
            <CardContent>
              {renderStepContent()}
            </CardContent>
            <CardFooter className="flex justify-between">
              <Button
                type="button"
                variant="outline"
                onClick={handlePrevious}
                disabled={currentStep === 0 || isSubmitting}
              >
                <ArrowLeft className="w-4 h-4 mr-2" />
                Previous
              </Button>
              {currentStep < STEPS.length - 1 ? (
                <Button type="button" onClick={handleNext} disabled={isSubmitting}>
                  Next
                  <ArrowRight className="w-4 h-4 ml-2" />
                </Button>
              ) : (
                <Button type="submit" disabled={isSubmitting}>
                  <CheckCircle2 className="w-4 h-4 mr-2" />
                  Submit Application
                </Button>
              )}
            </CardFooter>
          </form>
        </Form>
      </Card>
    </div>
  );
};

export default PartnerOnboarding;
