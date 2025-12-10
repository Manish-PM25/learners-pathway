import { useEffect, useState } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { CheckCircle, XCircle, Loader2 } from 'lucide-react';

const SSOCallback = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const [status, setStatus] = useState<'loading' | 'success' | 'error'>('loading');
  const [message, setMessage] = useState('Processing login...');

  useEffect(() => {
    const error = searchParams.get('error');
    const success = searchParams.get('success');
    const msg = searchParams.get('message');

    if (error) {
      setStatus('error');
      setMessage(decodeURIComponent(msg || 'An error occurred during authentication.'));
    } else if (success === 'true') {
      setStatus('success');
      setMessage(decodeURIComponent(msg || 'Successfully authenticated with partner provider.'));
    } else {
      // If no explicit error/success, we might assume it's valid or redirecting
      // For now, treat as success if no error param
      setStatus('success');
      setMessage('Authentication complete. Redirecting...');
      setTimeout(() => navigate('/dashboard'), 2000);
    }
  }, [searchParams, navigate]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50">
      <Card className="w-full max-w-md mx-4">
        <CardHeader>
          <CardTitle className="text-center">Partner Login</CardTitle>
        </CardHeader>
        <CardContent className="text-center">
          {status === 'loading' && (
            <div className="flex flex-col items-center py-8">
              <Loader2 className="w-12 h-12 text-primary animate-spin mb-4" />
              <p className="text-muted-foreground">{message}</p>
            </div>
          )}
          
          {status === 'success' && (
            <div className="flex flex-col items-center py-8">
              <CheckCircle className="w-12 h-12 text-green-500 mb-4" />
              <p className="text-lg font-medium mb-2">Success!</p>
              <p className="text-muted-foreground mb-6">{message}</p>
              <Button onClick={() => navigate('/dashboard')}>
                Go to Dashboard
              </Button>
            </div>
          )}

          {status === 'error' && (
            <div className="flex flex-col items-center py-8">
              <XCircle className="w-12 h-12 text-red-500 mb-4" />
              <p className="text-lg font-medium mb-2">Authentication Failed</p>
              <p className="text-muted-foreground mb-6">{message}</p>
              <Button variant="outline" onClick={() => navigate('/browse')}>
                Back to Catalog
              </Button>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
};

export default SSOCallback;
