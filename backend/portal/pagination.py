from rest_framework.pagination import PageNumberPagination

class StandardResultsSetPagination(PageNumberPagination):
    """
    Standard pagination class that allows clients to specify `page_size`
    via query parameter up to `max_page_size` (1000).
    Legacy `page_size=all|0|-1` values are capped at `max_page_size` to prevent DoS.
    """
    page_size = 20
    page_size_query_param = 'page_size'
    max_page_size = 1000

    def get_page_size(self, request):
        raw = request.query_params.get(self.page_size_query_param)
        if raw in ('all', '0', '-1'):
            return self.max_page_size
        return super().get_page_size(request)
