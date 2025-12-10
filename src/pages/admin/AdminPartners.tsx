import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { 
  CheckCircle2, 
  XCircle, 
  Clock, 
  MoreVertical, 
  Eye, 
  EyeOff, 
  Edit,
  Trash2,
  Building2,
  RefreshCw
} from 'lucide-react';
import { Tables } from '@/integrations/supabase/types';

type Partner = Tables<'partners'>;

type PartnerStatus = 'pending' | 'approved' | 'rejected';

const AdminPartners = () => {
  const { userRole, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<PartnerStatus>('pending');
  const [selectedPartner, setSelectedPartner] = useState<Partner | null>(null);
  const [isEditDrawerOpen, setIsEditDrawerOpen] = useState(false);
  const [deletePartnerId, setDeletePartnerId] = useState<string | null>(null);
  const [showSecrets, setShowSecrets] = useState<Record<string, boolean>>({});

  // Redirect non-admin users
  if (!authLoading && userRole !== 'admin') {
    navigate('/');
    return null;
  }

  // Fetch partners
  const { data: partners, isLoading } = useQuery({
    queryKey: ['partners', activeTab],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('partners')
        .select('*')
        .eq('status', activeTab)
        .order('created_at', { ascending: false });

      if (error) throw error;
      return data as Partner[];
    },
  });

  // Update partner status mutation
  const updateStatusMutation = useMutation({
    mutationFn: async ({ id, status, rejection_reason }: { id: string; status: PartnerStatus; rejection_reason?: string }) => {
      const { error } = await supabase
        .from('partners')
        .update({ status, rejection_reason: rejection_reason || null })
        .eq('id', id);

      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['partners'] });
      toast.success('Partner status updated successfully');
    },
    onError: (error) => {
      console.error('Error updating partner:', error);
      toast.error('Failed to update partner status');
    },
  });

  // Update partner mutation
  const updatePartnerMutation = useMutation({
    mutationFn: async (partner: Partial<Partner>) => {
      const { error } = await supabase
        .from('partners')
        .update(partner)
        .eq('id', partner.id!);

      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['partners'] });
      toast.success('Partner updated successfully');
      setIsEditDrawerOpen(false);
      setSelectedPartner(null);
    },
    onError: (error) => {
      console.error('Error updating partner:', error);
      toast.error('Failed to update partner');
    },
  });

  // Delete partner mutation
  const deletePartnerMutation = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase
        .from('partners')
        .delete()
        .eq('id', id);

      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['partners'] });
      toast.success('Partner deleted successfully');
      setDeletePartnerId(null);
    },
    onError: (error) => {
      console.error('Error deleting partner:', error);
      toast.error('Failed to delete partner');
    },
  });

  const handleApprove = (id: string) => {
    updateStatusMutation.mutate({ id, status: 'approved' });
  };

  const handleReject = (id: string) => {
    const reason = prompt('Enter rejection reason (optional):');
    updateStatusMutation.mutate({ id, status: 'rejected', rejection_reason: reason || undefined });
  };

  const handleEdit = (partner: Partner) => {
    setSelectedPartner(partner);
    setIsEditDrawerOpen(true);
  };

  const handleDelete = (id: string) => {
    setDeletePartnerId(id);
  };

  const handleSaveEdit = () => {
    if (selectedPartner) {
      updatePartnerMutation.mutate(selectedPartner);
    }
  };

  const toggleSecret = (field: string) => {
    setShowSecrets(prev => ({ ...prev, [field]: !prev[field] }));
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'approved':
        return (
          <Badge variant="default" className="bg-green-500">
            <CheckCircle2 className="w-3 h-3 mr-1" />
            Approved
          </Badge>
        );
      case 'rejected':
        return (
          <Badge variant="destructive">
            <XCircle className="w-3 h-3 mr-1" />
            Rejected
          </Badge>
        );
      default:
        return (
          <Badge variant="secondary">
            <Clock className="w-3 h-3 mr-1" />
            Pending
          </Badge>
        );
    }
  };

  const getAuthTypeBadge = (authType: string) => {
    return (
      <Badge variant="outline" className="uppercase">
        {authType}
      </Badge>
    );
  };

  const maskSecret = (secret: string | null, show: boolean) => {
    if (!secret) return 'Not set';
    if (show) return secret;
    return '••••••••••••';
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="text-center">
          <div className="w-16 h-16 border-4 border-primary border-t-transparent rounded-full animate-spin mx-auto mb-4" />
          <p className="text-muted-foreground">Loading partners...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="container mx-auto px-4 py-8">
      <div className="mb-6">
        <h1 className="text-3xl font-bold mb-2">Partner Management</h1>
        <p className="text-muted-foreground">Manage partner organizations and their integrations</p>
      </div>

      <Tabs value={activeTab} onValueChange={(value) => setActiveTab(value as PartnerStatus)}>
        <TabsList className="grid w-full max-w-md grid-cols-3">
          <TabsTrigger value="pending">
            Pending
            {partners && partners.length > 0 && (
              <Badge variant="secondary" className="ml-2">{partners.length}</Badge>
            )}
          </TabsTrigger>
          <TabsTrigger value="approved">Approved</TabsTrigger>
          <TabsTrigger value="rejected">Rejected</TabsTrigger>
        </TabsList>

        <TabsContent value={activeTab} className="mt-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Building2 className="w-5 h-5" />
                {activeTab.charAt(0).toUpperCase() + activeTab.slice(1)} Partners
              </CardTitle>
              <CardDescription>
                {activeTab === 'pending' && 'Review and approve or reject pending partner applications'}
                {activeTab === 'approved' && 'Manage approved partner integrations'}
                {activeTab === 'rejected' && 'View rejected partner applications'}
              </CardDescription>
            </CardHeader>
            <CardContent>
              {!partners || partners.length === 0 ? (
                <div className="text-center py-12 text-muted-foreground">
                  No {activeTab} partners found
                </div>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Organization</TableHead>
                      <TableHead>Contact</TableHead>
                      <TableHead>Auth Type</TableHead>
                      <TableHead>Last Sync</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {partners.map((partner) => (
                      <TableRow key={partner.id}>
                        <TableCell>
                          <div className="flex items-center gap-3">
                            {partner.logo_url && (
                              <img src={partner.logo_url} alt={partner.organization_name} className="w-10 h-10 object-contain rounded" />
                            )}
                            <div>
                              <div className="font-medium">{partner.organization_name}</div>
                              <div className="text-sm text-muted-foreground">{partner.contact_email}</div>
                            </div>
                          </div>
                        </TableCell>
                        <TableCell>
                          <div>
                            <div className="text-sm">{partner.contact_name}</div>
                            {partner.contact_phone && (
                              <div className="text-xs text-muted-foreground">{partner.contact_phone}</div>
                            )}
                          </div>
                        </TableCell>
                        <TableCell>{getAuthTypeBadge(partner.auth_type)}</TableCell>
                        <TableCell>
                          {partner.last_sync_at ? (
                            <div>
                              <div className="text-sm">{new Date(partner.last_sync_at).toLocaleDateString()}</div>
                              {partner.sync_status && (
                                <Badge variant={partner.sync_status === 'success' ? 'default' : 'destructive'} className="text-xs">
                                  {partner.sync_status}
                                </Badge>
                              )}
                            </div>
                          ) : (
                            <span className="text-muted-foreground">Never</span>
                          )}
                        </TableCell>
                        <TableCell>{getStatusBadge(partner.status)}</TableCell>
                        <TableCell className="text-right">
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button variant="ghost" size="sm">
                                <MoreVertical className="w-4 h-4" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuLabel>Actions</DropdownMenuLabel>
                              <DropdownMenuSeparator />
                              {partner.status === 'pending' && (
                                <>
                                  <DropdownMenuItem onClick={() => handleApprove(partner.id)}>
                                    <CheckCircle2 className="w-4 h-4 mr-2" />
                                    Approve
                                  </DropdownMenuItem>
                                  <DropdownMenuItem onClick={() => handleReject(partner.id)}>
                                    <XCircle className="w-4 h-4 mr-2" />
                                    Reject
                                  </DropdownMenuItem>
                                  <DropdownMenuSeparator />
                                </>
                              )}
                              <DropdownMenuItem onClick={() => handleEdit(partner)}>
                                <Edit className="w-4 h-4 mr-2" />
                                Edit
                              </DropdownMenuItem>
                              <DropdownMenuItem onClick={() => handleDelete(partner.id)} className="text-destructive">
                                <Trash2 className="w-4 h-4 mr-2" />
                                Delete
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Edit Drawer */}
      <Sheet open={isEditDrawerOpen} onOpenChange={setIsEditDrawerOpen}>
        <SheetContent className="sm:max-w-2xl overflow-y-auto">
          <SheetHeader>
            <SheetTitle>Edit Partner</SheetTitle>
            <SheetDescription>
              Update partner details and credentials
            </SheetDescription>
          </SheetHeader>
          {selectedPartner && (
            <div className="space-y-6 mt-6">
              <div className="space-y-4">
                <h3 className="font-semibold">Basic Information</h3>
                <div className="space-y-2">
                  <Label htmlFor="edit-org-name">Organization Name</Label>
                  <Input
                    id="edit-org-name"
                    value={selectedPartner.organization_name}
                    onChange={(e) => setSelectedPartner({ ...selectedPartner, organization_name: e.target.value })}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="edit-contact-name">Contact Name</Label>
                  <Input
                    id="edit-contact-name"
                    value={selectedPartner.contact_name}
                    onChange={(e) => setSelectedPartner({ ...selectedPartner, contact_name: e.target.value })}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="edit-contact-email">Contact Email</Label>
                  <Input
                    id="edit-contact-email"
                    type="email"
                    value={selectedPartner.contact_email}
                    onChange={(e) => setSelectedPartner({ ...selectedPartner, contact_email: e.target.value })}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="edit-contact-phone">Contact Phone</Label>
                  <Input
                    id="edit-contact-phone"
                    value={selectedPartner.contact_phone || ''}
                    onChange={(e) => setSelectedPartner({ ...selectedPartner, contact_phone: e.target.value })}
                  />
                </div>
              </div>

              {selectedPartner.auth_type === 'oauth' && (
                <div className="space-y-4">
                  <h3 className="font-semibold">OAuth Configuration</h3>
                  <div className="space-y-2">
                    <Label htmlFor="edit-oauth-client-id">Client ID</Label>
                    <div className="flex gap-2">
                      <Input
                        id="edit-oauth-client-id"
                        type={showSecrets['oauth_client_id'] ? 'text' : 'password'}
                        value={selectedPartner.oauth_client_id || ''}
                        onChange={(e) => setSelectedPartner({ ...selectedPartner, oauth_client_id: e.target.value })}
                      />
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        onClick={() => toggleSecret('oauth_client_id')}
                      >
                        {showSecrets['oauth_client_id'] ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </Button>
                    </div>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="edit-oauth-client-secret">Client Secret</Label>
                    <div className="flex gap-2">
                      <Input
                        id="edit-oauth-client-secret"
                        type={showSecrets['oauth_client_secret'] ? 'text' : 'password'}
                        value={selectedPartner.oauth_client_secret || ''}
                        onChange={(e) => setSelectedPartner({ ...selectedPartner, oauth_client_secret: e.target.value })}
                      />
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        onClick={() => toggleSecret('oauth_client_secret')}
                      >
                        {showSecrets['oauth_client_secret'] ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </Button>
                    </div>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="edit-oauth-auth-url">Authorization URL</Label>
                    <Input
                      id="edit-oauth-auth-url"
                      value={selectedPartner.oauth_authorization_url || ''}
                      onChange={(e) => setSelectedPartner({ ...selectedPartner, oauth_authorization_url: e.target.value })}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="edit-oauth-token-url">Token URL</Label>
                    <Input
                      id="edit-oauth-token-url"
                      value={selectedPartner.oauth_token_url || ''}
                      onChange={(e) => setSelectedPartner({ ...selectedPartner, oauth_token_url: e.target.value })}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="edit-oauth-scopes">OAuth Scopes</Label>
                    <Input
                      id="edit-oauth-scopes"
                      value={selectedPartner.oauth_scopes || ''}
                      onChange={(e) => setSelectedPartner({ ...selectedPartner, oauth_scopes: e.target.value })}
                    />
                  </div>
                </div>
              )}

              {selectedPartner.auth_type === 'saml' && (
                <div className="space-y-4">
                  <h3 className="font-semibold">SAML Configuration</h3>
                  <div className="space-y-2">
                    <Label htmlFor="edit-saml-sso-url">SSO URL</Label>
                    <Input
                      id="edit-saml-sso-url"
                      value={selectedPartner.saml_sso_url || ''}
                      onChange={(e) => setSelectedPartner({ ...selectedPartner, saml_sso_url: e.target.value })}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="edit-saml-entity-id">Entity ID</Label>
                    <Input
                      id="edit-saml-entity-id"
                      value={selectedPartner.saml_entity_id || ''}
                      onChange={(e) => setSelectedPartner({ ...selectedPartner, saml_entity_id: e.target.value })}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="edit-saml-certificate">Certificate</Label>
                    <Textarea
                      id="edit-saml-certificate"
                      value={selectedPartner.saml_certificate || ''}
                      onChange={(e) => setSelectedPartner({ ...selectedPartner, saml_certificate: e.target.value })}
                      rows={6}
                      className="font-mono text-sm"
                    />
                  </div>
                </div>
              )}

              <div className="space-y-4">
                <h3 className="font-semibold">Integration Configuration</h3>
                <div className="space-y-2">
                  <Label htmlFor="edit-api-endpoint">API Endpoint</Label>
                  <Input
                    id="edit-api-endpoint"
                    value={selectedPartner.api_endpoint || ''}
                    onChange={(e) => setSelectedPartner({ ...selectedPartner, api_endpoint: e.target.value })}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="edit-api-key">API Key</Label>
                  <div className="flex gap-2">
                    <Input
                      id="edit-api-key"
                      type={showSecrets['api_key'] ? 'text' : 'password'}
                      value={selectedPartner.api_key || ''}
                      onChange={(e) => setSelectedPartner({ ...selectedPartner, api_key: e.target.value })}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      onClick={() => toggleSecret('api_key')}
                    >
                      {showSecrets['api_key'] ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </Button>
                  </div>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="edit-webhook-url">Webhook URL</Label>
                  <Input
                    id="edit-webhook-url"
                    value={selectedPartner.webhook_url || ''}
                    onChange={(e) => setSelectedPartner({ ...selectedPartner, webhook_url: e.target.value })}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="edit-notes">Notes</Label>
                  <Textarea
                    id="edit-notes"
                    value={selectedPartner.notes || ''}
                    onChange={(e) => setSelectedPartner({ ...selectedPartner, notes: e.target.value })}
                    rows={4}
                  />
                </div>
              </div>

              <div className="flex gap-2 pt-4">
                <Button onClick={handleSaveEdit} disabled={updatePartnerMutation.isPending}>
                  Save Changes
                </Button>
                <Button variant="outline" onClick={() => setIsEditDrawerOpen(false)}>
                  Cancel
                </Button>
              </div>
            </div>
          )}
        </SheetContent>
      </Sheet>

      {/* Delete Confirmation Dialog */}
      <AlertDialog open={!!deletePartnerId} onOpenChange={() => setDeletePartnerId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Are you sure?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete the partner and all associated data. This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => deletePartnerId && deletePartnerMutation.mutate(deletePartnerId)}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

export default AdminPartners;
