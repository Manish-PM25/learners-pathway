import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { Card, CardContent, CardDescription, CardHeader, CardTitle, CardFooter } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Star, Users, BookOpen, ArrowRight, ExternalLink } from 'lucide-react';
import { usePartnerSso } from '@/hooks/usePartnerSso';
import { format } from 'date-fns';

interface Pathway {
  id: string;
  title: string;
  description: string;
  image_url: string | null;
  creator_id: string;
  created_at: string;
  updated_at: string;
  profiles?: {
    full_name: string;
  };
  enrollments?: { count: number }[];
  milestones?: { count: number }[];
}

interface PartnerCourse {
  id: string;
  title: string;
  description: string | null;
  provider_logo: string | null;
  company_name: string;
  synced_at: string;
  partner_id: string;
  external_url: string;
}

const BrowsePathways = () => {
  const [pathways, setPathways] = useState<Pathway[]>([]);
  const [partnerCourses, setPartnerCourses] = useState<PartnerCourse[]>([]);
  const [loading, setLoading] = useState(true);
  const { user } = useAuth();
  const navigate = useNavigate();
  const { initiatePartnerSso, isLoading: isSsoLoading } = usePartnerSso();

  useEffect(() => {
    if (!user) return;
    fetchContent();
  }, [user]);

  const fetchContent = async () => {
    setLoading(true);
    await Promise.all([fetchPathways(), fetchPartnerCourses()]);
    setLoading(false);
  };

  const fetchPathways = async () => {
    const { data, error } = await supabase
      .from('pathways')
      .select(`
        *,
        profiles:creator_id(full_name),
        enrollments:enrollments(count),
        milestones:milestones(count)
      `)
      .eq('is_published', true)
      .order('created_at', { ascending: false });

    if (error) {
      console.error('Error fetching pathways:', error);
    } else {
      setPathways(data || []);
    }
  };

  const fetchPartnerCourses = async () => {
    const { data, error } = await supabase
      .from('partner_courses')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) {
      console.error('Error fetching partner courses:', error);
    } else {
      setPartnerCourses(data || []);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="text-center">
          <div className="w-16 h-16 border-4 border-primary border-t-transparent rounded-full animate-spin mx-auto mb-4" />
          <p className="text-muted-foreground">Loading content...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-b from-background to-primary/5">
      <div className="container mx-auto px-4 py-8">
        <div className="mb-8">
          <h1 className="text-4xl font-bold mb-2 bg-gradient-to-r from-primary to-secondary bg-clip-text text-transparent">
            Browse Learning Content
          </h1>
          <p className="text-muted-foreground text-lg">
            Discover curated learning experiences from our experts and partners
          </p>
        </div>

        <div className="mb-12">
          <h2 className="text-2xl font-bold mb-6 flex items-center gap-2">
            <BookOpen className="w-6 h-6 text-primary" />
            Internal Pathways
          </h2>
          {pathways.length === 0 ? (
            <div className="text-center py-8 bg-muted/30 rounded-lg">
               <p className="text-muted-foreground">No pathways available yet</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {pathways.map((pathway) => (
                <Card
                  key={pathway.id}
                  className="group hover:shadow-lg transition-all duration-300 cursor-pointer border-2 hover:border-primary/50 overflow-hidden flex flex-col h-full"
                  onClick={() => navigate(`/pathway/${pathway.id}`)}
                >
                  <div className="relative h-48 bg-gradient-to-br from-primary/10 to-secondary/10 overflow-hidden shrink-0">
                    {pathway.image_url ? (
                      <img 
                        src={pathway.image_url} 
                        alt={pathway.title}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                    ) : (
                      <div className="flex items-center justify-center h-full">
                        <BookOpen className="w-20 h-20 text-primary/30" />
                      </div>
                    )}
                    <div className="absolute top-4 left-4">
                      <Badge className="bg-background/90 text-foreground hover:bg-background">
                        Course
                      </Badge>
                    </div>
                  </div>
                  <CardHeader>
                    <div className="flex items-start justify-between gap-2 mb-2">
                      <CardTitle className="text-xl group-hover:text-primary transition-colors line-clamp-2">
                        {pathway.title}
                      </CardTitle>
                    </div>
                    <div className="flex items-center gap-4 text-sm text-muted-foreground mb-2">
                      <div className="flex items-center gap-1">
                        <Star className="w-4 h-4 fill-yellow-400 text-yellow-400" />
                        <span>4.3</span>
                      </div>
                      <div className="flex items-center gap-1">
                        <Users className="w-4 h-4" />
                        <span>{pathway.enrollments?.[0]?.count || 0} enrolled</span>
                      </div>
                    </div>
                    <CardDescription className="line-clamp-2">
                      {pathway.description || 'No description available'}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="mt-auto">
                    <div className="flex items-center justify-between">
                      <span className="text-sm text-muted-foreground">
                        By {pathway.profiles?.full_name || 'Unknown'}
                      </span>
                      <Button variant="ghost" size="sm" className="group-hover:translate-x-1 transition-transform">
                        View <ArrowRight className="w-4 h-4 ml-1" />
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </div>

        {partnerCourses.length > 0 && (
          <div>
             <h2 className="text-2xl font-bold mb-6 flex items-center gap-2">
              <ExternalLink className="w-6 h-6 text-secondary" />
              Partner Providers
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {partnerCourses.map((course) => (
                <Card key={course.id} className="group hover:shadow-lg transition-all duration-300 border-2 border-secondary/20 hover:border-secondary/50 overflow-hidden flex flex-col h-full">
                  <div className="relative h-48 bg-white flex items-center justify-center p-6 shrink-0">
                    {course.provider_logo ? (
                      <img 
                        src={course.provider_logo} 
                        alt={course.company_name}
                        className="max-w-full max-h-full object-contain"
                      />
                    ) : (
                      <div className="text-2xl font-bold text-secondary">{course.company_name}</div>
                    )}
                    <div className="absolute top-4 left-4">
                      <Badge variant="secondary" className="bg-secondary/10 text-secondary hover:bg-secondary/20">
                        Partner
                      </Badge>
                    </div>
                  </div>
                  <CardHeader>
                    <div className="flex items-center justify-between mb-2">
                       <span className="text-sm font-medium text-secondary">
                        {course.company_name}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        Synced {format(new Date(course.synced_at), 'MMM d, yyyy')}
                      </span>
                    </div>
                    <CardTitle className="text-xl group-hover:text-secondary transition-colors line-clamp-2">
                      {course.title}
                    </CardTitle>
                    <CardDescription className="line-clamp-2 mt-2">
                      {course.description || 'No description available'}
                    </CardDescription>
                  </CardHeader>
                  <CardFooter className="mt-auto pt-6">
                    <Button 
                      className="w-full bg-secondary hover:bg-secondary/90 text-white gap-2"
                      onClick={() => initiatePartnerSso(course.id)}
                      disabled={isSsoLoading}
                    >
                      {isSsoLoading ? 'Connecting...' : 'Start with Partner'}
                      {!isSsoLoading && <ExternalLink className="w-4 h-4" />}
                    </Button>
                  </CardFooter>
                </Card>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default BrowsePathways;
